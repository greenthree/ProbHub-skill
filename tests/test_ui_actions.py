import tempfile
import unittest
from pathlib import Path

from probhub.errors import ProbHubError
from probhub.webui_actions import (
    ALLOWED_WEBUI_ACTIONS,
    build_action_command,
    list_workspace_packages,
)


def _sample_workspace():
    return {
        "schema_version": 1,
        "problems": [
            {"id": "A_prob", "directory": "A_prob"},
            {"id": "B_prob", "directory": "B_prob"},
        ],
    }


class WebUiActionsTests(unittest.TestCase):
    def test_remediation_action_codes_map_to_expected_cli_subcommands(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws = _sample_workspace()
            cmd, meta = build_action_command(
                tmp,
                ws,
                "remediation",
                problem_id="A_prob",
                params={"action_code": "refresh_sealed_revision"},
            )
            self.assertEqual(cmd[-5:], ["seal", "A_prob", "--no-cache", "--seed", "12345"])
            self.assertEqual(meta["action_code"], "refresh_sealed_revision")

            cmd2, _ = build_action_command(
                tmp,
                ws,
                "remediation",
                problem_id="B_prob",
                params={"action_code": "refresh_calibration_evidence"},
            )
            self.assertEqual(cmd2[-3:], ["judge", "B_prob", "--no-cache"])

    def test_unknown_action_and_unknown_problem_are_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws = _sample_workspace()
            with self.assertRaises(ProbHubError) as ctx:
                build_action_command(tmp, ws, "rm -rf /", problem_id="A_prob")
            self.assertEqual(ctx.exception.code, "unsupported_action")

            with self.assertRaises(ProbHubError) as ctx2:
                build_action_command(tmp, ws, "lint", problem_id="../escape")
            self.assertEqual(ctx2.exception.code, "unknown_problem")

    def test_stress_and_mutation_params_are_validated_and_bounded(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws = _sample_workspace()
            cmd, _ = build_action_command(
                tmp,
                ws,
                "stress",
                problem_id="A_prob",
                params={
                    "rounds": 80,
                    "seed": 12345,
                    "against": "code/wa_bug.cpp",
                    "fixate": "secret_hack_01",
                    "group": "hack_group",
                },
            )
            self.assertIn("--against", cmd)
            self.assertIn("--fixate", cmd)
            self.assertIn("secret_hack_01", cmd)
            with self.assertRaises(ProbHubError):
                build_action_command(
                    tmp,
                    ws,
                    "stress",
                    problem_id="A_prob",
                    params={"replay": "latest", "fixate": "secret_hack_01", "against": "code/wa.cpp"},
                )
            with self.assertRaises(ProbHubError):
                build_action_command(
                    tmp,
                    ws,
                    "stress",
                    problem_id="A_prob",
                    params={"fixate": "secret_hack_01"},
                )
            with self.assertRaises(ProbHubError):
                build_action_command(
                    tmp,
                    ws,
                    "stress",
                    problem_id="A_prob",
                    params={"against": "/etc/passwd"},
                )

            mcmd, _ = build_action_command(
                tmp,
                ws,
                "mutation",
                problem_id="A_prob",
                params={"jobs": 2, "operators": ["comparison-boundary", "integer-boundary"]},
            )
            self.assertIn("comparison-boundary", mcmd)
            self.assertIn("integer-boundary", mcmd)

            with self.assertRaises(ProbHubError):
                build_action_command(
                    tmp,
                    ws,
                    "mutation",
                    problem_id="A_prob",
                    params={"jobs": 8},
                )
            with self.assertRaises(ProbHubError):
                build_action_command(
                    tmp,
                    ws,
                    "mutation",
                    problem_id="A_prob",
                    params={"operators": ["nonexistent-op"]},
                )

    def test_verify_package_rejects_path_traversal_and_lists_safe_zips(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dist = root / "dist"
            dist.mkdir()
            (dist / "A_prob.zip").write_bytes(b"PK\x05\x06" + b"\x00" * 18)

            pkgs = list_workspace_packages(root)
            self.assertEqual([p["path"] for p in pkgs], ["dist/A_prob.zip"])

            cmd, meta = build_action_command(
                root,
                _sample_workspace(),
                "verify-package",
                problem_id="A_prob",
                params={"zip_path": "dist/A_prob.zip", "require_pdf": True},
            )
            self.assertIn("verify-package", cmd)
            self.assertEqual(meta["zip_path"], "dist/A_prob.zip")

            with self.assertRaises(ProbHubError) as ctx:
                build_action_command(
                    root,
                    _sample_workspace(),
                    "verify-package",
                    params={"zip_path": "../outside.zip"},
                )
            self.assertEqual(ctx.exception.code, "invalid_zip_path")

    def test_all_expected_actions_are_allowlisted(self):
        for expected in (
            "remediation",
            "lint",
            "judge",
            "judge-qa",
            "sample-check",
            "gen",
            "stress",
            "mutation",
            "seal",
            "assemble",
            "package",
            "verify-package",
        ):
            self.assertIn(expected, ALLOWED_WEBUI_ACTIONS)



    def test_action_service_runs_subprocess_with_package_root_pythonpath(self):
        import os, sys, time
        from unittest import mock
        from probhub.webui_tasks import BoundedTaskExecutor
        from probhub.webui_actions import WebUiActionService

        executor = BoundedTaskExecutor(max_workers=1, max_queued=4, name="test-actions")
        svc = WebUiActionService(executor=executor, execution_deadline=15.0)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                with mock.patch.dict(os.environ, {}, clear=False):
                    os.environ.pop("PYTHONPATH", None)
                    accepted, job_id = svc.enqueue(
                        tmp,
                        [sys.executable, "-m", "probhub", "--version"],
                        {"action": "lint", "display_command": "probhub --version"},
                    )
                self.assertTrue(accepted)
                self.assertIsNotNone(job_id)
                deadline = time.time() + 10.0
                job = None
                while time.time() < deadline:
                    job = svc.get(job_id)
                    if job and job["status"] not in {"queued", "running", "cancelling"}:
                        break
                    time.sleep(0.05)
                self.assertIsNotNone(job)
                self.assertEqual(job["status"], "success", job.get("logs"))
                self.assertIn("0.7", job.get("logs", ""))
        finally:
            svc.shutdown()
            executor.shutdown(wait=True)



    def test_all_built_commands_parse_cleanly_with_real_cli_parser(self):
        from probhub.cli import build_parser
        from probhub.remediation import KNOWN_ACTION_CODES
        from probhub.mutation_config import MUTATION_OPERATORS

        parser = build_parser()
        ws = _sample_workspace()
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "dist").mkdir()
            (root / "dist" / "A_prob.zip").write_bytes(b"PK\x05\x06" + b"\x00" * 18)
            matrix = [
                *[("remediation", "A_prob", {"action_code": code}) for code in sorted(KNOWN_ACTION_CODES)],
                ("lint", None, {}),
                ("judge", "A_prob", {"no_cache": True}),
                ("judge-qa", "A_prob", {"no_cache": True}),
                ("sample-check", "A_prob", {"no_cache": False}),
                ("gen", "A_prob", {"apply": True, "cases": "secret_01"}),
                ("stress", "A_prob", {"rounds": 50, "seed": 0, "against": "code/wa.cpp", "fixate": "secret_h1", "group": "hack"}),
                ("mutation", "A_prob", {"max_mutants": 32, "jobs": 2, "timeout": 60, "operators": list(MUTATION_OPERATORS)}),
                ("seal", "A_prob", {"no_cache": True, "rounds": 20, "seed": 0}),
                ("assemble", None, {}),
                ("package", "A_prob", {"allow_missing_pdf": True}),
                ("verify-package", "A_prob", {"zip_path": "dist/A_prob.zip", "require_pdf": True}),
            ]
            for action, pid, params in matrix:
                argv, _ = build_action_command(root, ws, action, problem_id=pid, params=params)
                parsed = parser.parse_args(argv[3:])
                self.assertTrue(hasattr(parsed, "handler"))

    def test_action_service_cancel_and_timeout_release_slots(self):
        import sys, threading, time
        from probhub.webui_tasks import BoundedTaskExecutor
        from probhub.webui_actions import WebUiActionService

        executor = BoundedTaskExecutor(max_workers=1, max_queued=4, name="test-cancel-timeout")
        svc = WebUiActionService(executor=executor, execution_deadline=0.4)
        slot = threading.BoundedSemaphore(1)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                # 1. Cancel a running subprocess
                self.assertTrue(slot.acquire(blocking=False))
                ok, jid = svc.enqueue(
                    tmp,
                    [sys.executable, "-c", "import time; time.sleep(10)"],
                    {"action": "stress", "display_command": "sleep"},
                    task_slot=slot,
                )
                self.assertTrue(ok)
                time.sleep(0.15)
                svc.cancel(jid)
                end = time.time() + 5.0
                job = None
                while time.time() < end:
                    job = svc.get(jid)
                    if job and job["status"] not in {"queued", "running", "cancelling"}:
                        break
                    time.sleep(0.05)
                self.assertEqual(job["status"], "cancelled")
                # Slot must be released back to capacity=1
                self.assertTrue(slot.acquire(blocking=False))

                # 2. Execution deadline kills runaway subprocess and releases slot
                ok2, jid2 = svc.enqueue(
                    tmp,
                    [sys.executable, "-c", "import time; time.sleep(10)"],
                    {"action": "stress", "display_command": "sleep-timeout"},
                    task_slot=slot,
                )
                self.assertTrue(ok2)
                end2 = time.time() + 5.0
                job2 = None
                while time.time() < end2:
                    job2 = svc.get(jid2)
                    if job2 and job2["status"] not in {"queued", "running", "cancelling"}:
                        break
                    time.sleep(0.05)
                self.assertEqual(job2["status"], "failed")
                self.assertIn("deadline exceeded", job2.get("logs", ""))
                self.assertTrue(slot.acquire(blocking=False))
                slot.release()
        finally:
            svc.shutdown()
            executor.shutdown(wait=True)

    def test_verify_package_rejects_absolute_paths_and_symlinks(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dist = root / "dist"
            dist.mkdir()
            target_zip = dist / "A_prob.zip"
            target_zip.write_bytes(b"PK\x05\x06" + b"\x00" * 18)
            ws = _sample_workspace()

            with self.assertRaises(ProbHubError) as ctx:
                build_action_command(
                    root,
                    ws,
                    "verify-package",
                    params={"zip_path": str(target_zip)},
                )
            self.assertEqual(ctx.exception.code, "invalid_zip_path")

            with self.assertRaises(ProbHubError) as ctx_root:
                build_action_command(
                    root,
                    ws,
                    "verify-package",
                    params={"zip_path": "/A_prob.zip"},
                )
            self.assertEqual(ctx_root.exception.code, "invalid_zip_path")

            link_zip = dist / "link.zip"
            try:
                link_zip.symlink_to(target_zip)
            except OSError as exc:
                self.skipTest(f"symlinks unavailable on this platform: {exc}")

            with self.assertRaises(ProbHubError) as ctx_link:
                build_action_command(
                    root,
                    ws,
                    "verify-package",
                    params={"zip_path": "dist/link.zip"},
                )
            self.assertEqual(ctx_link.exception.code, "invalid_zip_path")

    def test_safe_token_and_bounded_float_reject_flag_injection_and_non_finite(self):
        with tempfile.TemporaryDirectory() as tmp:
            ws = _sample_workspace()
            for bad_key, bad_val in (
                ("against", "--evil"),
                ("fixate", "-hack"),
                ("group", "-g"),
                ("replay", "-r"),
            ):
                with self.subTest(bad_key=bad_key):
                    with self.assertRaises(ProbHubError) as ctx:
                        build_action_command(
                            tmp,
                            ws,
                            "stress",
                            problem_id="A_prob",
                            params={bad_key: bad_val, **({"against": "code/wa.cpp"} if bad_key in {"fixate", "group"} else {})},
                        )
                    self.assertEqual(ctx.exception.code, "invalid_action_params")

            with self.assertRaises(ProbHubError) as ctx_case:
                build_action_command(
                    tmp,
                    ws,
                    "gen",
                    problem_id="A_prob",
                    params={"cases": "-secret_01"},
                )
            self.assertEqual(ctx_case.exception.code, "invalid_action_params")

            for bad_timeout in (float("nan"), float("inf"), float("-inf")):
                with self.subTest(bad_timeout=bad_timeout):
                    with self.assertRaises(ProbHubError) as ctx_nan:
                        build_action_command(
                            tmp,
                            ws,
                            "mutation",
                            problem_id="A_prob",
                            params={"timeout": bad_timeout},
                        )
                    self.assertEqual(ctx_nan.exception.code, "invalid_action_params")

    def test_action_service_prioritizes_process_cleanup_failure(self):
        import sys
        import time
        from unittest import mock
        from probhub.process_control import PROCESS_CLEANUP_FAILED
        from probhub.webui_tasks import BoundedTaskExecutor
        from probhub.webui_actions import WebUiActionService

        executor = BoundedTaskExecutor(max_workers=1, max_queued=4, name="test-cleanup-fail")
        svc = WebUiActionService(executor=executor, execution_deadline=10.0)
        try:
            with tempfile.TemporaryDirectory() as tmp:
                real_spawn = __import__("probhub.webui_actions", fromlist=["spawn_managed"]).spawn_managed

                def _failing_cleanup_spawn(*args, **kwargs):
                    managed = real_spawn(*args, **kwargs)
                    managed.terminate = lambda: {"ok": False, "errors": ["mock leftover pid 9999"]}
                    return managed

                with mock.patch("probhub.webui_actions.spawn_managed", side_effect=_failing_cleanup_spawn):
                    ok, jid = svc.enqueue(
                        tmp,
                        [sys.executable, "-c", "print('{\"ok\": true}')"],
                        {"action": "lint", "display_command": "probhub lint"},
                    )
                    self.assertTrue(ok)
                    end = time.time() + 5.0
                    job = None
                    while time.time() < end:
                        job = svc.get(jid)
                        if job and job["status"] not in {"queued", "running", "cancelling"}:
                            break
                        time.sleep(0.05)
                    self.assertIsNotNone(job)
                    self.assertEqual(job["status"], "failed")
                    self.assertEqual(job.get("failure_code"), PROCESS_CLEANUP_FAILED)
                    self.assertIn("mock leftover pid 9999", job.get("logs", ""))
        finally:
            svc.shutdown()
            executor.shutdown(wait=True)


class WebUiActionHttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import importlib.util
        spec = importlib.util.spec_from_file_location(
            "actions_http_ui",
            Path(__file__).resolve().parents[1] / "scripts" / "ui.py",
        )
        cls.ui = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.ui)
        cls.client = cls.ui.app.test_client()

    @classmethod
    def tearDownClass(cls):
        cls.ui.shutdown_webui_tasks()

    @property
    def csrf_headers(self):
        return {"X-ProbHub-CSRF": self.ui.WEBUI_CSRF_TOKEN}

    def test_actions_run_rejects_invalid_json_and_params_and_releases_slot(self):
        initial_value = self.ui.WEBUI_REQUEST_SLOTS._value
        resp = self.client.post(
            "/api/actions/run",
            data="not-json",
            content_type="application/json",
            headers=self.csrf_headers,
        )
        self.assertEqual(resp.status_code, 400)
        self.assertEqual(resp.get_json()["code"], "invalid_payload")
        self.assertEqual(self.ui.WEBUI_REQUEST_SLOTS._value, initial_value)

        resp_list = self.client.post(
            "/api/actions/run",
            json=["not", "an", "object"],
            headers=self.csrf_headers,
        )
        self.assertEqual(resp_list.status_code, 400)
        self.assertEqual(resp_list.get_json()["code"], "invalid_payload")
        self.assertEqual(self.ui.WEBUI_REQUEST_SLOTS._value, initial_value)

        resp_params = self.client.post(
            "/api/actions/run",
            json={"subtitle": "Demo", "action": "lint", "params": ["bad"]},
            headers=self.csrf_headers,
        )
        self.assertEqual(resp_params.status_code, 400)
        self.assertEqual(resp_params.get_json()["code"], "invalid_action_params")
        self.assertEqual(self.ui.WEBUI_REQUEST_SLOTS._value, initial_value)

    def test_actions_run_returns_429_when_request_slots_exhausted(self):
        from threading import BoundedSemaphore
        from unittest import mock

        empty_slots = BoundedSemaphore(1)
        empty_slots.acquire()
        with mock.patch.object(self.ui, "WEBUI_REQUEST_SLOTS", empty_slots):
            resp = self.client.post(
                "/api/actions/run",
                json={"subtitle": "Demo", "action": "lint"},
                headers=self.csrf_headers,
            )
        self.assertEqual(resp.status_code, 429)
        self.assertEqual(resp.get_json()["code"], "queue_full")

    def test_actions_job_routes_validate_job_id_and_packages_list(self):
        import os
        resp_get = self.client.get("/api/actions/job/not-a-hex-id")
        self.assertEqual(resp_get.status_code, 400)

        resp_cancel = self.client.post(
            "/api/actions/job/not-a-hex-id/cancel",
            headers=self.csrf_headers,
        )
        self.assertEqual(resp_cancel.status_code, 400)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / ".probhub").mkdir()
            (root / ".probhub" / "workspace.yaml").write_text(
                "schema_version: 1\ncontest:\n  title: Demo\n  subtitle: Demo\ntypst:\n  directory: typst-statement/Demo\nproblems:\n  - id: P01\n    directory: P01\n",
                encoding="utf-8",
            )
            (root / "typst-statement" / "Demo").mkdir(parents=True)
            (root / "typst-statement" / "Demo" / "main.typ").write_text("// test\n", encoding="utf-8")
            (root / "P01").mkdir()
            (root / "dist").mkdir()
            (root / "dist" / "P01.zip").write_bytes(b"PK\x05\x06" + b"\x00" * 18)

            prev_cwd = os.getcwd()
            try:
                os.chdir(root)
                resp_pkg = self.client.get("/api/actions/packages?subtitle=Demo")
            finally:
                os.chdir(prev_cwd)
            self.assertEqual(resp_pkg.status_code, 200)
            payload = resp_pkg.get_json()
            self.assertTrue(payload["success"])
            self.assertEqual([p["path"] for p in payload["packages"]], ["dist/P01.zip"])

    def test_stress_artifact_routes_list_load_and_reject_traversal(self):
        import json
        import os

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / ".probhub").mkdir()
            (root / ".probhub" / "workspace.yaml").write_text(
                "schema_version: 1\ncontest:\n  title: Demo\n  subtitle: Demo\ntypst:\n  directory: typst-statement/Demo\nproblems:\n  - id: P01\n    directory: P01\n",
                encoding="utf-8",
            )
            (root / "typst-statement" / "Demo").mkdir(parents=True)
            (root / "typst-statement" / "Demo" / "main.typ").write_text("// test\n", encoding="utf-8")
            artifact_dir = root / "P01" / ".probhub" / "stress" / "20261208-120000-r2-s99"
            artifact_dir.mkdir(parents=True)
            (artifact_dir / "metadata.json").write_text(
                json.dumps({
                    "schema_version": 2,
                    "problem_id": "P01",
                    "created_at": "2026-12-08T12:00:00+00:00",
                    "kind": "counterexample",
                    "reason": "accepted_tle",
                    "message": "interactive idle timeout exceeded",
                    "judge_type": "interactive",
                    "seed": 99,
                    "round": 2,
                    "replayable": True,
                }),
                encoding="utf-8",
            )
            (artifact_dir / "accepted.transcript.json").write_text(
                json.dumps({
                    "mode": "interactive",
                    "status": "TLE",
                    "timeout_kind": "idle",
                    "transcript_bytes": 12,
                    "transcript_limit": 4096,
                    "transcript_truncated": False,
                    "rounds": [
                        {
                            "index": 1,
                            "label": "Interactive Session",
                            "duration_ms": 401,
                            "bytes_in": 4,
                            "bytes_out": 0,
                            "status": "TLE",
                            "entries": [{"direction": "interactor_to_solution", "data": "42\n"}],
                        }
                    ],
                }),
                encoding="utf-8",
            )

            prev_cwd = os.getcwd()
            try:
                os.chdir(root)
                resp_list = self.client.get("/api/actions/stress-artifacts?subtitle=Demo&problem_id=P01")
                resp_detail = self.client.get(
                    "/api/actions/stress-artifact?subtitle=Demo&problem_id=P01&artifact=20261208-120000-r2-s99"
                )
                resp_bad = self.client.get(
                    "/api/actions/stress-artifact?subtitle=Demo&problem_id=P01&artifact=../escape"
                )
            finally:
                os.chdir(prev_cwd)

            self.assertEqual(resp_list.status_code, 200)
            list_payload = resp_list.get_json()
            self.assertTrue(list_payload["success"])
            self.assertEqual(len(list_payload["artifacts"]), 1)
            self.assertTrue(list_payload["artifacts"][0]["has_accepted_transcript"])
            self.assertEqual(list_payload["latest"]["accepted_transcript"]["timeout_kind"], "idle")

            self.assertEqual(resp_detail.status_code, 200)
            detail_payload = resp_detail.get_json()
            self.assertEqual(detail_payload["artifact"], "20261208-120000-r2-s99")
            self.assertEqual(detail_payload["accepted_transcript"]["mode"], "interactive")

            self.assertEqual(resp_bad.status_code, 400)
            self.assertEqual(resp_bad.get_json()["code"], "invalid_artifact_path")


if __name__ == "__main__":
    unittest.main()
