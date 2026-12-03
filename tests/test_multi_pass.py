import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import yaml

from probhub.cli import main as cli_main
from probhub.io import read_yaml, write_yaml
from probhub.judging import judge_problem
from probhub.linting import lint_problem
from probhub.package_tools import build_package, generate_domjudge_config, verify_package
from probhub.process_control import ProcessCancelled
from probhub.special_judges import execute_multi_pass_session
from probhub.workspace import load_workspace, select_entries


REPO_ROOT = Path(__file__).resolve().parents[1]


class MultiPassIntegrationTests(unittest.TestCase):
    def _create_workspace_and_problem(self, root: Path, problem_id: str, judge_type: str):
        rc = cli_main(["--workspace", str(root), "init", str(root)])
        self.assertEqual(rc, 0)
        rc = cli_main(["--workspace", str(root), "new", problem_id, "--judge", judge_type])
        self.assertEqual(rc, 0)
        problem_dir = root / problem_id
        config = read_yaml(problem_dir / "probhub.yaml")
        return problem_dir, config

    def test_multi_pass_batch_full_pipeline(self):
        with tempfile.TemporaryDirectory(prefix="probhub-mp-batch-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._create_workspace_and_problem(root, "M1", "multi-pass")

            self.assertEqual(config["judge"]["type"], "multi-pass")
            self.assertEqual(config["judge"]["output_validator"], "code/output_validator.cpp")
            self.assertEqual(config["judge"]["multi_pass"], {"max_passes": 2, "interactive": False})

            _, ws = load_workspace(root)
            entry = select_entries(ws, [problem_dir.name])[0]
            lint = lint_problem(root, ws, entry)
            self.assertTrue(lint["ok"], lint)

            judge = judge_problem(REPO_ROOT, problem_dir, use_cache=False)
            self.assertTrue(judge["ok"], judge)

            zip_path = root / "M1.zip"
            generate_domjudge_config(problem_dir, config)
            build_package(problem_dir, zip_path, config=config)
            verify = verify_package(
                zip_path,
                require_pdf=False,
                expected_config=config,
                source_problem_dir=problem_dir,
                run_validator=True,
            )
            self.assertTrue(verify["ok"], verify)
            with ZipFile(zip_path) as zf:
                meta = yaml.safe_load(zf.read("problem.yaml"))
            self.assertEqual(meta["validation"], "custom multi-pass")
            self.assertEqual(meta["limits"]["validation_passes"], 2)

    def test_multi_pass_interactive_full_pipeline(self):
        with tempfile.TemporaryDirectory(prefix="probhub-mp-inter-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._create_workspace_and_problem(
                root, "M2", "multi-pass-interactive"
            )

            self.assertEqual(config["judge"]["type"], "multi-pass")
            self.assertEqual(config["judge"]["multi_pass"], {"max_passes": 2, "interactive": True})
            config["judge"]["multi_pass"]["max_passes"] = 3
            write_yaml(problem_dir / "probhub.yaml", config)

            _, ws = load_workspace(root)
            entry = select_entries(ws, [problem_dir.name])[0]
            lint = lint_problem(root, ws, entry)
            self.assertTrue(lint["ok"], lint)

            judge = judge_problem(REPO_ROOT, problem_dir, use_cache=False)
            self.assertTrue(judge["ok"], judge)
            transcript_events = [e for e in judge["events"] if e.get("type") == "transcript"]
            self.assertTrue(transcript_events, "interactive multi-pass should emit transcript events")

            zip_path = root / "M2.zip"
            generate_domjudge_config(problem_dir, config)
            build_package(problem_dir, zip_path, config=config)
            verify = verify_package(
                zip_path,
                require_pdf=False,
                expected_config=config,
                source_problem_dir=problem_dir,
                run_validator=True,
            )
            self.assertTrue(verify["ok"], verify)
            with ZipFile(zip_path) as zf:
                meta = yaml.safe_load(zf.read("problem.yaml"))
            self.assertEqual(meta["type"].split(), ["pass-fail", "interactive", "multi-pass"])
            self.assertNotIn("validation", meta)
            self.assertEqual(meta["limits"]["validation_passes"], 3)

            for validation, passes, code in (
                ("custom multi-pass interactive", 3, "package_invalid_judge_type"),
                (None, True, "package_invalid_validation_passes"),
                (None, None, "package_invalid_validation_passes"),
                (None, 2, "package_validation_passes_mismatch"),
            ):
                with self.subTest(validation=validation, passes=passes):
                    altered = {**meta, "limits": dict(meta["limits"])}
                    if validation is not None:
                        altered["validation"] = validation
                    if passes is None:
                        altered["limits"].pop("validation_passes")
                    else:
                        altered["limits"]["validation_passes"] = passes
                    write_yaml(problem_dir / "problem.yaml", altered)
                    build_package(problem_dir, zip_path, config=config)
                    result = verify_package(zip_path, require_pdf=False, expected_config=config,
                                            source_problem_dir=problem_dir)
                    self.assertFalse(result["ok"], result)
                    self.assertIn(code, {diag["code"] for diag in result["diagnostics"]})

    def test_multi_pass_lint_validation_errors(self):
        with tempfile.TemporaryDirectory(prefix="probhub-mp-lint-") as tmp:
            root = Path(tmp)
            problem_dir, config = self._create_workspace_and_problem(root, "M3", "multi-pass")

            config["judge"]["multi_pass"]["max_passes"] = 17
            config["judge"]["checker"] = "code/output_validator.cpp"
            config["stress"] = {"generator": "code/inmaker.cpp"}
            write_yaml(problem_dir / "probhub.yaml", config)

            _, ws = load_workspace(root)
            entry = select_entries(ws, [problem_dir.name])[0]
            lint = lint_problem(root, ws, entry)
            self.assertFalse(lint["ok"])
            joined = "\n".join(lint["errors"])
            self.assertIn("judge.multi_pass.max_passes", joined)
            self.assertIn("judge.checker is not used for multi-pass judging", joined)
            self.assertIn("stress is not supported for multi-pass judging", joined)

    def test_multi_pass_protocol_violations_return_fail(self):
        with tempfile.TemporaryDirectory(prefix="probhub-mp-proto-") as tmp:
            work = Path(tmp)
            in_file = work / "1.in"
            ans_file = work / "1.ans"
            in_file.write_text("1 2\n", encoding="utf-8")
            ans_file.write_text("3\n", encoding="utf-8")

            user_script = work / "user.py"
            user_script.write_text("print(3)\n", encoding="utf-8")

            # 1) Exceeds max_passes (always writes nextpass.in and exits 42)
            val_loop = work / "val_loop.py"
            val_loop.write_text(
                "import sys, pathlib\n"
                "(pathlib.Path(sys.argv[3]) / 'nextpass.in').write_text('1 2\\n')\n"
                "sys.exit(42)\n",
                encoding="utf-8",
            )
            res_loop = execute_multi_pass_session(
                [sys.executable, str(user_script)],
                [sys.executable, str(val_loop)],
                in_file,
                ans_file,
                max_passes=2,
                interactive=False,
                work_dir=work,
            )
            self.assertEqual(res_loop["status"], "FAIL")
            self.assertIn("max_passes=2", res_loop["message"])

            # 2) Writes nextpass.in with exit code 43 -> FAIL
            val_bad_wa = work / "val_bad_wa.py"
            val_bad_wa.write_text(
                "import sys, pathlib\n"
                "(pathlib.Path(sys.argv[3]) / 'nextpass.in').write_text('1 2\\n')\n"
                "sys.exit(43)\n",
                encoding="utf-8",
            )
            res_bad_wa = execute_multi_pass_session(
                [sys.executable, str(user_script)],
                [sys.executable, str(val_bad_wa)],
                in_file,
                ans_file,
                max_passes=2,
                interactive=False,
                work_dir=work,
            )
            self.assertEqual(res_bad_wa["status"], "FAIL")
            self.assertIn("unexpected exit code 43", res_bad_wa["message"])

            # 3) Exits 0 (invalid under strict DOMjudge Multi-Pass) -> FAIL
            val_zero = work / "val_zero.py"
            val_zero.write_text("import sys; sys.exit(0)\n", encoding="utf-8")
            res_zero = execute_multi_pass_session(
                [sys.executable, str(user_script)],
                [sys.executable, str(val_zero)],
                in_file,
                ans_file,
                max_passes=2,
                interactive=False,
                work_dir=work,
            )
            self.assertEqual(res_zero["status"], "FAIL")

            user_script.write_text("import time\ntime.sleep(4)\n", encoding="utf-8")
            for exit_code in (0, 1, 2):
                val_zero.write_text(f"import sys; sys.exit({exit_code})\n", encoding="utf-8")
                r = execute_multi_pass_session(
                    [sys.executable, str(user_script)], [sys.executable, str(val_zero)], in_file, ans_file,
                    interactive=True, work_dir=work, time_limit=2,
                )
                self.assertEqual((r["status"], r["actor"]), ("FAIL", "output_validator"), r)

    def test_real_three_pass_protocol_preserves_feedback_and_verdict(self):
        with tempfile.TemporaryDirectory(prefix="probhub-mp-three-") as tmp:
            work = Path(tmp)
            first = work / "case.in"
            first.write_text("1\n", encoding="utf-8")
            user = work / "contest.py"
            user.write_text("import sys\nprint(int(input()) + int(sys.argv[1]), flush=True)\n", encoding="utf-8")
            validator = work / "validate.py"
            validator.write_text(
                "import pathlib, sys\n"
                "number = int(pathlib.Path(sys.argv[2]).read_text())\n"
                "feedback = pathlib.Path(sys.argv[4])\n"
                "state = feedback / 'judgemessage.txt'\n"
                "assert number == (int(state.read_text()) + 1 if state.exists() else 1)\n"
                "assert not (feedback / 'nextpass.in').exists()\n"
                "if sys.argv[1] == 'interactive': print(number, flush=True)\n"
                "value = int(input())\n"
                "if number == 3: sys.exit(42 if value == number else 43)\n"
                "state.write_text(str(number))\n"
                "(feedback / 'nextpass.in').write_text(str(number + 1) + '\\n')\n"
                "sys.exit(42)\n",
                encoding="utf-8",
            )
            for interactive in (False, True):
                for offset, status in ((0, "AC"), (1, "WA")):
                    with self.subTest(interactive=interactive, status=status):
                        r = execute_multi_pass_session(
                            [sys.executable, str(user), str(offset)],
                            [sys.executable, str(validator), "interactive" if interactive else "batch"],
                            first, first, max_passes=3, interactive=interactive, work_dir=work, time_limit=3,
                            transcript_limit=3,
                        )
                        self.assertEqual(r["status"], status, r)
                        self.assertEqual(r["passes_executed"], 3)
                        self.assertTrue(r["cleanup"]["ok"], r)
                        if interactive:
                            self.assertTrue(r["transcript_truncated"])
                            self.assertEqual({entry["pass"] for entry in r["transcript"]}, {1})

    def test_real_validator_feedback_counts_against_budget(self):
        with tempfile.TemporaryDirectory(prefix="probhub-mp-budget-") as tmp:
            work = Path(tmp)
            first = work / "case.in"
            first.write_text("0\n", encoding="utf-8")
            user = work / "contest.py"
            user.write_text("print(0, flush=True)\n", encoding="utf-8")
            validator = work / "validate.py"
            for file_name in ("nextpass.in", "state.bin"):
                validator.write_text(
                    "import pathlib, sys\n"
                    "input()\n"
                    f"(pathlib.Path(sys.argv[3]) / {file_name!r}).write_bytes(b'x' * 1024)\n"
                    "sys.exit(42)\n",
                    encoding="utf-8",
                )
                for interactive in (False, True):
                    with self.subTest(file_name=file_name, interactive=interactive):
                        r = execute_multi_pass_session(
                            [sys.executable, str(user)], [sys.executable, str(validator)], first, first,
                            interactive=interactive, work_dir=work, time_limit=3, output_limit_bytes=64,
                        )
                        self.assertEqual((r["status"], r["termination_reason"]), ("FAIL", "output_limit"), r)
                        self.assertEqual(r["passes_executed"], 1)
                        self.assertTrue(r["cleanup"]["ok"], r)

    def test_control_and_runtime_cleanup_failures_override_verdict_or_cancellation(self):
        completed = {"reason": "completed", "returncode": 0}
        cleanup_failure = {"reason": "process_cleanup_failed", "returncode": 9, "message": "tree not cleaned"}
        with tempfile.TemporaryDirectory(prefix="probhub-mp-cleanup-") as tmp:
            work = Path(tmp)
            first = work / "case.in"
            first.touch()
            for results in ([cleanup_failure], [completed, cleanup_failure]):
                with patch("probhub.special_judges.run_managed_to_files", side_effect=results):
                    r = execute_multi_pass_session(["contestant"], ["validator"], first, first, work_dir=work)
                self.assertEqual((r["status"], r["termination_reason"], r["actor"]),
                                 ("FAIL", "process_cleanup_failed", "supervisor"), r)
                self.assertFalse(r["cleanup"]["ok"], r)
            for results in ([completed, {"reason": "completed", "returncode": 42}], [ProcessCancelled()]):
                with (
                    patch("probhub.special_judges.run_managed_to_files", side_effect=results),
                    patch("probhub.special_judges._remove_runtime_directory", return_value=(False, 20, "locked")),
                ):
                    r = execute_multi_pass_session(["contestant"], ["validator"], first, first, work_dir=work)
                self.assertEqual((r["status"], r["termination_reason"], r["failure_kind"]),
                                 ("FAIL", "cleanup_error", "cleanup_failure"), r)
            with patch("probhub.special_judges.run_managed_to_files", side_effect=ProcessCancelled):
                with self.assertRaises(ProcessCancelled):
                    execute_multi_pass_session(["contestant"], ["validator"], first, first, work_dir=work)


if __name__ == "__main__":
    unittest.main()
