import importlib.util
import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock


ROOT = Path(__file__).resolve().parents[1]


class UiThemeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location("theme_ui", ROOT / "scripts" / "ui.py")
        cls.ui = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.ui)
        cls.client = cls.ui.app.test_client()
        cls.css = (cls.ui.WEBUI_ASSET_DIR / "app.css").read_text(encoding="utf-8")
        cls.javascript = (cls.ui.WEBUI_ASSET_DIR / "app.js").read_text(encoding="utf-8")

    def test_index_contains_persistent_light_and_dark_theme_controls(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        theme_js = (self.ui.WEBUI_ASSET_DIR / "theme.js").read_text(encoding="utf-8")
        source_css = (ROOT / "webui" / "src" / "styles" / "index.css").read_text(encoding="utf-8")
        self.assertIn('html[data-theme="light"]', source_css)
        self.assertIn('html[data-theme="dark"]', source_css)
        self.assertIn("data-theme=light", self.css)
        self.assertIn("data-theme=dark", self.css)
        self.assertIn("localStorage.getItem('probhub-theme')", theme_js)
        self.assertIn("probhub-theme", self.javascript)
        self.assertIn('<script src="/webui/assets/theme.js"></script>', html)
        self.assertIn('<script defer src="/webui/assets/app.js"></script>', html)
        self.assertIn('切换到护眼暗夜模式', self.javascript)
        self.assertIn("brightness(0.92)", self.javascript)
        self.assertIn("cover-preview", self.javascript)
        self.assertIn("`.probhub/workspace.yaml` 中该题的 `directory` 配置", self.javascript)
        self.assertNotIn("`meta.json` 的 `display_name`", self.javascript)

    def test_initial_load_fetches_page_count_before_rendering_preview_image(self):
        store_src = (ROOT / "webui" / "src" / "store" / "useWorkspaceStore.ts").read_text(encoding="utf-8")
        viewer_src = (ROOT / "webui" / "src" / "components" / "PdfViewer.tsx").read_text(encoding="utf-8")
        self.assertIn("await loadSubtitle(subs[0])", store_src)
        self.assertIn("void get().loadPdfPages();", store_src)
        self.assertIn("if (!currentSubtitle || pdfPageCount <= 0)", viewer_src)

    def test_pdf_page_count_ignores_stale_subtitle_responses(self):
        store_src = (ROOT / "webui" / "src" / "store" / "useWorkspaceStore.ts").read_text(encoding="utf-8")
        self.assertIn("const sub = get().currentSubtitle;", store_src)
        self.assertIn("if (get().currentSubtitle === sub)", store_src)
        self.assertIn("set({ pdfPageCount: pages });", store_src)
        self.assertIn("if (coverSaveTimer) clearTimeout(coverSaveTimer);", store_src)
        self.assertIn("pdfPageCount: 0,", store_src)

    def test_theme_uses_css_variables_without_changing_api_markup(self):
        html = self.ui.HTML_TEMPLATE
        source_css = (ROOT / "webui" / "src" / "styles" / "index.css").read_text(encoding="utf-8")
        api_src = (ROOT / "webui" / "src" / "api" / "client.ts").read_text(encoding="utf-8")
        self.assertIn("--primary-bg-top:", source_css)
        self.assertIn("--bg-surface:", source_css)
        self.assertIn("--bg-elevated:", source_css)
        self.assertIn("linear-gradient(180deg, var(--primary-bg-top), var(--primary-bg-bottom))", source_css)
        self.assertIn('var(--primary-bg-top),var(--primary-bg-bottom)', self.css)
        self.assertIn('<div id="root"', html)
        for endpoint in ("/api/subtitles", "/api/compile", "/api/distribute", "/api/submission/run"):
            self.assertIn(endpoint, api_src)
            self.assertIn(endpoint, self.javascript)

    def test_pdf_preview_renders_into_process_temp_cache(self):
        original_cwd = Path.cwd()
        temp = tempfile.TemporaryDirectory()
        try:
            root = Path(temp.name)
            statement = root / "typst-statement" / "QA"
            statement.mkdir(parents=True)
            pdf = statement / "main.pdf"
            pdf.write_bytes(b"fixture pdf")
            (root / ".probhub").mkdir()
            (root / ".probhub" / "workspace.yaml").write_text(
                "schema_version: 1\n"
                "typst:\n"
                "  directory: typst-statement/QA\n"
                "problems:\n"
                "  - id: A\n"
                "    directory: A\n",
                encoding="utf-8",
            )
            os.chdir(root)
            def fake_render(command, **kwargs):
                Path(command[-1] + ".png").write_bytes(b"fixture png")
                return {"reason": "completed", "returncode": 0}

            with (
                mock.patch.object(self.ui, "bounded_pdf_page_count", return_value=1),
                mock.patch.object(self.ui, "run_managed_to_files", side_effect=fake_render),
            ):
                response = self.client.get("/api/pdf-page/QA/0")
            self.assertEqual(response.status_code, 200)
            payload = response.get_data()
            response.close()
            self.assertEqual(payload, b"fixture png")
            self.assertFalse((statement / ".preview").exists())
        finally:
            os.chdir(original_cwd)
            temp.cleanup()

    def test_invalid_pdf_is_bounded_and_preserves_api_shape(self):
        original_cwd = Path.cwd()
        temp = tempfile.TemporaryDirectory()
        try:
            root = Path(temp.name)
            statement = root / "typst-statement" / "QA"
            statement.mkdir(parents=True)
            (statement / "main.pdf").write_bytes(b"malformed pdf")
            (root / ".probhub").mkdir()
            (root / ".probhub" / "workspace.yaml").write_text(
                "schema_version: 1\n"
                "typst:\n"
                "  directory: typst-statement/QA\n"
                "problems:\n"
                "  - id: A\n"
                "    directory: A\n",
                encoding="utf-8",
            )
            os.chdir(root)
            error = self.ui.ProbHubError(
                "PDF processing timed out",
                code="pdf_processing_failed",
            )
            with mock.patch.object(
                self.ui,
                "bounded_pdf_page_count",
                side_effect=error,
            ):
                count = self.client.get("/api/pdf-pages/QA")
                page = self.client.get("/api/pdf-page/QA/0")
            self.assertEqual(count.status_code, 200)
            self.assertEqual(count.get_json(), {"pages": 0})
            self.assertEqual(page.status_code, 500)
            self.assertEqual(page.get_data(as_text=True), "Invalid PDF")
        finally:
            os.chdir(original_cwd)
            temp.cleanup()


if __name__ == "__main__":
    unittest.main()
