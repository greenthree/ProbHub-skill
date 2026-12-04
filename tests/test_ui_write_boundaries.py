import copy
import importlib.util
import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from probhub.io import read_yaml, write_json, write_yaml


ROOT = Path(__file__).resolve().parents[1]


def load_ui():
    spec = importlib.util.spec_from_file_location("write_boundary_ui", ROOT / "scripts" / "ui.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class UiWriteBoundaryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ui = load_ui()
        cls.client = cls.ui.app.test_client()
        cls.client.environ_base["HTTP_X_PROBHUB_CSRF"] = cls.ui.WEBUI_CSRF_TOKEN

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.original_cwd = Path.cwd()
        os.chdir(self.root)
        (self.root / ".probhub").mkdir()
        (self.root / "typst-statement/Contest").mkdir(parents=True)
        (self.root / "typst-statement/Contest/main.typ").write_text("// fixture\n", encoding="utf-8")
        write_yaml(self.root / ".probhub/workspace.yaml", {
            "schema_version": 1,
            "contest": {"title": "Fixture", "subtitle": "Contest", "author": "Team", "date": "2026"},
            "typst": {"directory": "typst-statement/Contest"},
            "problems": [{"id": "A", "directory": "A"}],
        })
        problem = self.root / "A"
        (problem / "code").mkdir(parents=True)
        (problem / "data/sample").mkdir(parents=True)
        (problem / "data/secret").mkdir(parents=True)
        (problem / "problem.md").write_text(
            "# Alpha\n\n## 题目描述\n\nDescription.\n\n"
            "## 输入格式\n\nInput.\n\n## 输出格式\n\nOutput.\n",
            encoding="utf-8",
        )
        (problem / "diagram.png").write_bytes(b"fixture image")
        (problem / "code/hidden.png").write_bytes(b"not a statement asset")
        (problem / "data/sample/1.in").write_text("1\n", encoding="utf-8")
        (problem / "data/sample/1.ans").write_text("1\n", encoding="utf-8")
        (problem / "data/secret/1.in").write_text("2\n", encoding="utf-8")
        (problem / "data/secret/1.ans").write_text("2\n", encoding="utf-8")
        (problem / "code/validator.cpp").write_text("int main(){}\n", encoding="utf-8")
        (problem / "code/std.cpp").write_text("int main(){}\n", encoding="utf-8")
        write_yaml(problem / "probhub.yaml", {
            "schema_version": 1,
            "id": "A",
            "name": "Alpha",
            "display_name": "Alpha",
            "difficulty": 2,
            "tags": ["math"],
            "limits": {"time": 1, "memory": 256, "output": 64, "processes": 32},
            "statement": {"source": "problem.md"},
            "judge": {"type": "standard", "validator": "code/validator.cpp"},
            "solutions": {"accepted": ["code/std.cpp"], "brute": [], "wrong": []},
            "data": {"sample_dir": "data/sample", "secret_dir": "data/secret"},
        })
        for relative, content in (
            ("A/meta.json", b"old meta"),
            ("A/problem.yaml", b"old package config"),
            ("A/domjudge-problem.ini", b"old ini"),
            ("A/problem.pdf", b"old problem pdf"),
            ("A/.probhub/build-manifest.json", b"old manifest"),
            ("A.zip", b"old zip"),
            ("typst-statement/Contest/problems.json", b"old problems"),
            ("typst-statement/Contest/main.pdf", b"old main pdf"),
        ):
            path = self.root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)

    def tearDown(self):
        os.chdir(self.original_cwd)
        self.temp.cleanup()

    def file_state(self):
        return {
            path.relative_to(self.root).as_posix(): path.read_bytes()
            for path in self.root.rglob("*")
            if path.is_file()
            and ".preview" not in path.parts
            and path.relative_to(self.root).as_posix() != ".probhub/build.lock"
        }

    def load_payload(self):
        response = self.client.get("/api/data?subtitle=Contest")
        self.assertEqual(response.status_code, 200)
        return response.get_json()

    def test_navigation_gets_are_byte_for_byte_read_only(self):
        before = self.file_state()
        self.assertEqual(self.client.get("/api/subtitles").status_code, 200)
        self.assertEqual(self.client.get("/api/data?subtitle=Contest").status_code, 200)
        health = self.client.get("/api/health?subtitle=Contest")
        self.assertEqual(health.status_code, 200, health.get_data(as_text=True))
        payload = health.get_json()
        self.assertTrue(payload["success"])
        self.assertEqual(payload["schema_version"], 1)
        self.assertEqual([item["id"] for item in payload["problems"]], ["A"])
        self.assertIn("lint", payload["problems"][0])
        self.assertIn("constraints", payload["problems"][0])
        self.assertIn("checkpoint", payload["problems"][0])
        self.assertIn("artifacts", payload["problems"][0])
        self.assertNotIn("secret/1", health.get_data(as_text=True))
        self.assertEqual(self.client.get("/api/config/Contest").status_code, 200)
        self.assertEqual(self.client.get("/api/pdf-pages/Contest").status_code, 200)
        self.assertEqual(self.file_state(), before)

    def test_health_empty_workspace_is_read_only_and_explicit(self):
        workspace = read_yaml(self.root / ".probhub/workspace.yaml")
        workspace["problems"] = []
        write_yaml(self.root / ".probhub/workspace.yaml", workspace)
        before = self.file_state()
        response = self.client.get("/api/health?subtitle=Contest")
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        payload = response.get_json()
        self.assertTrue(payload["success"])
        self.assertEqual(payload["problems"], [])
        self.assertEqual(payload["summary"]["problems"], 0)
        self.assertEqual(self.file_state(), before)

    def test_old_workspace_is_rejected_without_legacy_fallback_or_writes(self):
        original_cwd = Path.cwd()
        temp = tempfile.TemporaryDirectory()
        try:
            root = Path(temp.name)
            old = root / "typst-statement" / "Contest"
            old.mkdir(parents=True)
            (old / "problems.json").write_text("[]\n", encoding="utf-8")
            (old / "main.typ").write_text("// old workspace\n", encoding="utf-8")
            before = {
                path.relative_to(root).as_posix(): path.read_bytes()
                for path in root.rglob("*")
                if path.is_file()
            }
            os.chdir(root)
            requests = [
                self.client.get("/api/subtitles"),
                self.client.get("/api/data?subtitle=Contest"),
                self.client.get("/api/health?subtitle=Contest"),
                self.client.post("/api/data", json={"subtitle": "Contest", "problems": []}),
                self.client.post("/api/compile", json={"subtitle": "Contest"}),
                self.client.post("/api/distribute", json={"subtitle": "Contest"}),
                self.client.get("/api/config/Contest"),
                self.client.get("/api/pdf-pages/Contest"),
            ]
            for response in requests:
                with self.subTest(path=response.request.path):
                    self.assertEqual(response.status_code, 409)
                    self.assertEqual(response.get_json()["code"], "migration_required")
            after = {
                path.relative_to(root).as_posix(): path.read_bytes()
                for path in root.rglob("*")
                if path.is_file()
            }
            self.assertEqual(after, before)
        finally:
            os.chdir(original_cwd)
            temp.cleanup()

    def test_schema_statement_assets_are_served_read_only_with_path_boundaries(self):
        before = self.file_state()
        response = self.client.get("/api/problem-assets/Contest/A/diagram.png")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, b"fixture image")
        response.close()
        self.assertEqual(self.client.get("/api/problem-assets/Contest/A/code/hidden.png").status_code, 404)
        self.assertEqual(self.client.get("/api/problem-assets/Contest/A/problem.md").status_code, 404)
        self.assertEqual(self.client.get("/api/problem-assets/Contest/A/%2E%2E/outside.png").status_code, 404)
        self.assertEqual(self.file_state(), before)

    def test_schema_cover_save_updates_workspace_without_touching_typst_sources(self):
        response = self.client.get("/api/config/Contest")
        config = response.get_json()["config"]
        self.assertEqual(config["logo"], "school-badge.png")
        main_before = (self.root / "typst-statement/Contest/main.typ").read_bytes()
        config["title"] = "Updated Contest"
        config["logo"] = "custom-logo.svg"
        config["logo_width"] = "8cm"
        response = self.client.post("/api/config/Contest", json=config)
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        workspace = (self.root / ".probhub/workspace.yaml").read_text(encoding="utf-8")
        self.assertIn("title: Updated Contest", workspace)
        self.assertIn("logo: custom-logo.svg", workspace)
        self.assertIn("logo_width: 8cm", workspace)
        self.assertEqual((self.root / "typst-statement/Contest/main.typ").read_bytes(), main_before)

    def test_stale_cover_revision_returns_conflict(self):
        config = self.client.get("/api/config/Contest").get_json()["config"]
        workspace = self.root / ".probhub/workspace.yaml"
        workspace.write_text(workspace.read_text(encoding="utf-8") + "\n", encoding="utf-8")
        before = workspace.read_bytes()
        response = self.client.post("/api/config/Contest", json=config)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.get_json()["code"], "source_conflict")
        self.assertEqual(workspace.read_bytes(), before)

    def test_schema_save_changes_sources_but_not_generated_artifacts(self):
        payload = self.load_payload()
        generated = {
            relative: (self.root / relative).read_bytes()
            for relative in (
                "A/meta.json",
                "A/problem.yaml",
                "A/domjudge-problem.ini",
                "A/problem.pdf",
                "A/.probhub/build-manifest.json",
                "A.zip",
                "typst-statement/Contest/problems.json",
                "typst-statement/Contest/main.pdf",
            )
        }
        payload[0]["problem"]["display_name"] = "Alpha Revised"
        payload[0]["problem"]["time_limit"] = 2
        payload[0]["statement"]["description"] = "Changed description."
        payload[0]["problem"]["samples"][0]["output"] = "2"

        response = self.client.post("/api/data", json={"subtitle": "Contest", "problems": payload})
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertTrue(response.get_json()["success"])
        self.assertIn("Changed description.", (self.root / "A/problem.md").read_text(encoding="utf-8"))
        self.assertEqual((self.root / "A/data/sample/1.ans").read_text(encoding="utf-8"), "2\n")
        config = (self.root / "A/probhub.yaml").read_text(encoding="utf-8")
        self.assertIn("display_name: Alpha Revised", config)
        self.assertIn("time: 2", config)
        for relative, content in generated.items():
            with self.subTest(relative=relative):
                self.assertEqual((self.root / relative).read_bytes(), content)

    def test_schema_save_preserves_solution_run_domain_and_independence_fields(self):
        problem = self.root / "A"
        (problem / "code/std2.cpp").write_text(
            "int alternate(){return 1;}\n",
            encoding="utf-8",
        )
        config_path = problem / "probhub.yaml"
        config = read_yaml(config_path)
        config["solutions"]["accepted"].append({
            "file": "code/std2.cpp",
            "run_on": ["samples"],
            "expected": {"status": "AC", "groups": ["samples"], "all": True},
            "independence": {
                "from": "code/std.cpp",
                "basis": "key_implementation",
                "note": "Independent implementation used only for sample-domain review.",
            },
        })
        config["data"]["groups"] = [
            {"name": "samples", "patterns": ["sample/*"]},
        ]
        write_yaml(config_path, config)

        payload = self.load_payload()
        payload[0]["statement"]["description"] = "Changed while preserving solution metadata."
        response = self.client.post(
            "/api/data",
            json={"subtitle": "Contest", "problems": payload},
        )

        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        saved = read_yaml(config_path)
        secondary = saved["solutions"]["accepted"][1]
        self.assertEqual(secondary["run_on"], ["samples"])
        self.assertEqual(secondary["expected"]["groups"], ["samples"])
        self.assertEqual(secondary["independence"]["from"], "code/std.cpp")
        self.assertEqual(secondary["independence"]["basis"], "key_implementation")

    def test_large_schema_save_is_not_limited_by_submission_upload_budget(self):
        payload = self.load_payload()
        description = "Large but valid statement content.\n" * 40000
        self.assertGreater(
            len(description.encode("utf-8")),
            self.ui.MAX_SUBMISSION_REQUEST_BYTES,
        )
        payload[0]["statement"]["description"] = description

        response = self.client.post(
            "/api/data",
            json={"subtitle": "Contest", "problems": payload},
        )

        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertTrue(response.get_json()["success"])
        self.assertIn(description, (self.root / "A/problem.md").read_text(encoding="utf-8"))

    def test_unchanged_schema_save_is_byte_for_byte_read_only(self):
        payload = self.load_payload()
        before = self.file_state()
        response = self.client.post("/api/data", json={"subtitle": "Contest", "problems": payload})
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertEqual(self.file_state(), before)

    def test_schema_save_reorders_workspace_and_adds_sample_without_touching_artifacts(self):
        payload = self.load_payload()
        payload[0]["problem"]["samples"].append({"input": "3", "output": "3"})
        response = self.client.post("/api/data", json={"subtitle": "Contest", "problems": payload})
        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        saved = response.get_json()["problems"]
        self.assertEqual(len(saved[0]["problem"]["samples"]), 2)
        self.assertTrue((self.root / "A/data/sample/2.in").is_file())
        self.assertTrue((self.root / "A/data/sample/2.ans").is_file())
        self.assertEqual((self.root / "A/meta.json").read_bytes(), b"old meta")
        self.assertEqual((self.root / "A.zip").read_bytes(), b"old zip")

    def test_invalid_schema_edit_rolls_back_all_sources(self):
        payload = self.load_payload()
        before = self.file_state()
        payload[0]["problem"]["memory_limit"] = 300
        response = self.client.post("/api/data", json={"subtitle": "Contest", "problems": payload})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["code"], "invalid_editor_payload")
        self.assertEqual(self.file_state(), before)

    def test_boolean_difficulty_is_rejected_without_writing_sources(self):
        payload = self.load_payload()
        before = self.file_state()
        payload[0]["problem"]["difficulty"] = True

        response = self.client.post(
            "/api/data",
            json={"subtitle": "Contest", "problems": payload},
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["code"], "invalid_editor_payload")
        self.assertEqual(self.file_state(), before)

    def test_stale_revision_returns_conflict_without_overwrite(self):
        payload = self.load_payload()
        statement = self.root / "A/problem.md"
        statement.write_text(statement.read_text(encoding="utf-8") + "\nExternal change.\n", encoding="utf-8")
        before = self.file_state()
        payload[0]["statement"]["description"] = "Editor change."
        response = self.client.post("/api/data", json={"subtitle": "Contest", "problems": payload})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.get_json()["code"], "source_conflict")
        self.assertEqual(self.file_state(), before)

    def test_schema_preview_does_not_publish_live_artifacts(self):
        staged_pdf = self.root / "staged.pdf"
        staged_pdf.write_bytes(b"preview pdf")
        before = self.file_state()
        snapshot = mock.MagicMock()
        snapshot.root = self.root
        snapshot.workspace = {"typst": {"directory": "typst-statement/Contest"}}
        snapshot.loaded_problems = ()
        context = mock.MagicMock()
        context.__enter__.return_value = snapshot
        plan = mock.MagicMock()
        with (
            mock.patch.object(self.ui, "create_build_plan", return_value=plan),
            mock.patch.object(self.ui, "create_build_snapshot", return_value=context),
            mock.patch.object(self.ui, "compile_collection", return_value=(self.root, staged_pdf, [])),
        ):
            response = self.client.post("/api/compile", json={"subtitle": "Contest"})
            self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
            self.assertTrue(response.get_json()["preview"])
            self.assertEqual(self.file_state(), before)
            self.assertEqual(
                self.ui._preview_pdf_path(
                    "Contest",
                    root=self.root,
                    workspace=snapshot.workspace,
                ).read_bytes(),
                b"preview pdf",
            )

    def test_schema_preview_cache_uses_live_workspace_identity_for_snapshot_pdf(self):
        snapshot = mock.MagicMock()
        snapshot.root = self.root / "temporary-snapshot"
        snapshot.root.mkdir()
        snapshot.workspace = {"typst": {"directory": "typst-statement/Contest"}}
        snapshot.loaded_problems = ()
        context = mock.MagicMock()
        context.__enter__.return_value = snapshot
        context.__exit__.return_value = False
        staged_pdf = self.root / "staged-main.pdf"
        staged_pdf.write_bytes(b"snapshot pdf")
        before = self.file_state()
        plan = mock.MagicMock()
        plan.root = self.root

        with (
            mock.patch.object(self.ui, "create_build_plan", return_value=plan),
            mock.patch.object(self.ui, "create_build_snapshot", return_value=context),
            mock.patch.object(self.ui, "compile_collection", return_value=(self.root, staged_pdf, [])),
        ):
            response = self.client.post("/api/compile", json={"subtitle": "Contest"})

        self.assertEqual(response.status_code, 200, response.get_data(as_text=True))
        self.assertEqual(
            self.ui._preview_pdf_path(
                "Contest",
                root=self.root,
                workspace=snapshot.workspace,
            ).read_bytes(),
            b"snapshot pdf",
        )
        self.assertEqual(self.file_state(), before)

    def test_schema_distribute_delegates_to_core_build(self):
        result = {
            "ok": True,
            "batch_id": "batch",
            "pdfs": {"A": {"path": str(self.root / "A/problem.pdf"), "pages": 1}},
        }
        with mock.patch.object(self.ui, "build_workspace", return_value=result) as build:
            response = self.client.post("/api/distribute", json={"subtitle": "Contest"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["batch_id"], "batch")
        build.assert_called_once()

    def test_schema_distribute_reports_locked_artifact_as_http_409(self):
        with mock.patch.object(
            self.ui,
            "build_workspace",
            side_effect=self.ui.ProbHubError("locked", code="artifact_busy"),
        ):
            response = self.client.post("/api/distribute", json={"subtitle": "Contest"})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.get_json()["code"], "artifact_busy")

    def test_schema_distribute_preserves_core_remediation_details(self):
        remediation = {
            "action_code": "refresh_sealed_revision",
            "command": ["probhub", "seal", "A", "--no-cache", "--seed", "12345"],
            "description": "Refresh the sealed revision.",
            "documentation": "references/cli.md#13-build",
            "manual_review_required": False,
        }
        with mock.patch.object(
            self.ui,
            "build_workspace",
            side_effect=self.ui.ProbHubError(
                "sealed revision required",
                code="sealed_revision_required",
                details={"remediation": remediation},
            ),
        ):
            response = self.client.post("/api/distribute", json={"subtitle": "Contest"})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.get_json()["remediation"], remediation)

    def test_schema_preview_reports_build_conflict_as_http_409(self):
        with mock.patch.object(
            self.ui,
            "create_build_plan",
            side_effect=self.ui.ProbHubError("busy", code="build_busy"),
        ):
            response = self.client.post("/api/compile", json={"subtitle": "Contest"})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.get_json()["code"], "build_busy")

    def test_schema_save_reports_writer_conflict_as_http_409(self):
        payload = self.load_payload()
        with mock.patch.object(
            self.ui,
            "workspace_build_lock",
            side_effect=self.ui.ProbHubError("busy", code="build_busy"),
        ):
            response = self.client.post("/api/data", json={"subtitle": "Contest", "problems": payload})
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.get_json()["code"], "build_busy")

    def test_schema_sandbox_selection_uses_workspace_id_not_generated_meta(self):
        info = self.ui._sandbox_problem_info("Contest", 0)
        self.assertTrue(info["matched"])
        self.assertTrue(os.path.samefile(info["dir"], self.root / "A"))
        self.assertEqual(info["name"], "Alpha")
        self.assertTrue(info["script_exists"])
        self.assertTrue(info["runnable"])

    def test_existing_visual_template_and_theme_markers_are_unchanged(self):
        css = (self.ui.WEBUI_ASSET_DIR / "app.css").read_text(encoding="utf-8")
        javascript = (self.ui.WEBUI_ASSET_DIR / "app.js").read_text(encoding="utf-8")
        source_css = (ROOT / "webui" / "src" / "styles" / "index.css").read_text(encoding="utf-8")
        api_src = (ROOT / "webui" / "src" / "api" / "client.ts").read_text(encoding="utf-8")
        self.assertIn('html[data-theme="light"]', source_css)
        self.assertIn('html[data-theme="dark"]', source_css)
        self.assertIn("data-theme=light", css)
        self.assertIn("data-theme=dark", css)
        self.assertIn("cover-preview", javascript)
        self.assertIn("/api/compile", javascript)
        self.assertIn("/api/distribute", javascript)
        self.assertIn("/api/problem-assets/", javascript)
        self.assertIn("school-badge.png", javascript)
        self.assertIn("enqueueWriter", api_src)
        self.assertIn("postWriterJson", api_src)


if __name__ == "__main__":
    unittest.main()
