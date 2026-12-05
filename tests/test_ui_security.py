import importlib.util
import html
import io
import json
import re
import shutil
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

from probhub.process_control import run_managed_to_files
from werkzeug.test import EnvironBuilder


ROOT = Path(__file__).resolve().parents[1]


def find_headless_browser():
    candidates = [
        shutil.which("google-chrome"),
        shutil.which("chrome"),
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
        Path("C:/Program Files/Google/Chrome/Application/chrome.exe"),
        Path("C:/Program Files (x86)/Google/Chrome/Application/chrome.exe"),
        shutil.which("msedge"),
        Path("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"),
        Path("C:/Program Files/Microsoft/Edge/Application/msedge.exe"),
    ]
    return next((str(candidate) for candidate in candidates if candidate and Path(candidate).is_file()), None)


HEADLESS_BROWSER = find_headless_browser()


def remove_tree_after_handle_release(path, attempts=20, delay=0.05):
    """Retry Windows cleanup while a just-exited browser releases log handles."""
    path = Path(path)
    for attempt in range(attempts):
        try:
            shutil.rmtree(path)
            return
        except FileNotFoundError:
            return
        except PermissionError:
            if attempt + 1 == attempts:
                raise
            time.sleep(delay)


def load_ui():
    spec = importlib.util.spec_from_file_location("security_ui", ROOT / "scripts" / "ui.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class UiSecurityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ui = load_ui()
        cls.client = cls.ui.app.test_client()

    @classmethod
    def tearDownClass(cls):
        cls.ui.shutdown_webui_tasks()

    @property
    def csrf_headers(self):
        return {"X-ProbHub-CSRF": self.ui.WEBUI_CSRF_TOKEN}

    def test_index_injects_startup_token_and_uses_only_local_assets(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        html = response.get_data(as_text=True)
        self.assertIn(
            f'<meta name="probhub-csrf-token" content="{self.ui.WEBUI_CSRF_TOKEN}">',
            html,
        )
        self.assertEqual(re.findall(r"<script(?![^>]*\bsrc=)[^>]*>", html), [])
        self.assertNotIn("<style", html)
        self.assertNotRegex(html, r"(?:src|href)=['\"]https?://")
        for asset in self.ui.WEBUI_ENTRY_ASSETS:
            self.assertIn(f'/webui/assets/{asset}', html)

    def test_webui_csp_static_gate_passes(self):
        html_content = (ROOT / "scripts" / "webui" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn("crossorigin", html_content.lower())
        self.assertNotRegex(html_content, r"\son[a-z]+\s*=")
        for asset in self.ui.WEBUI_ENTRY_ASSETS:
            self.assertIn(f"/webui/assets/{asset}", html_content)

        if shutil.which("node"):
            result = subprocess.run(
                ["node", str(ROOT / "scripts" / "check_webui_csp.js")],
                cwd=ROOT,
                text=True,
                encoding="utf-8",
                errors="replace",
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=30,
                check=False,
            )
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)

    def test_only_declared_package_assets_are_served(self):
        expected_types = {
            "app.css": {"text/css"},
            "app.js": {"application/javascript", "text/javascript"},
            "logo.svg": {"image/svg+xml"},
            "markdown-sanitizer.js": {"application/javascript", "text/javascript"},
            "mathjax-config.js": {"application/javascript", "text/javascript"},
            "theme.js": {"application/javascript", "text/javascript"},
            "vendor/fonts.css": {"text/css"},
            "vendor/marked.js": {"application/javascript", "text/javascript"},
            "vendor/mathjax-tex-svg.js": {"application/javascript", "text/javascript"},
        }
        for name, content_types in expected_types.items():
            with self.subTest(name=name):
                response = self.client.get(f"/webui/assets/{name}")
                try:
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.get_data(), (self.ui.WEBUI_ASSET_DIR / name).read_bytes())
                    self.assertIn(response.mimetype, content_types)
                finally:
                    response.close()
        self.assertEqual((self.ui.WEBUI_ASSET_DIR / "logo.svg").read_bytes(), (ROOT / "logo.svg").read_bytes())
        self.assertEqual(self.client.get("/webui/assets/index.html").status_code, 404)
        self.assertEqual(self.client.get("/webui/assets/vendor/THIRD_PARTY_NOTICES.txt").status_code, 404)
        self.assertEqual(self.client.get("/webui/assets/vendor/licenses/marked.txt").status_code, 404)
        self.assertEqual(self.client.get("/webui/assets/vendor/licenses/react.txt").status_code, 404)
        self.assertEqual(self.client.get("/webui/assets/unknown.js").status_code, 404)

    def test_write_routes_reject_missing_or_invalid_csrf_token(self):
        requests = [
            ("/api/data", {}),
            ("/api/compile", {}),
            ("/api/distribute", {}),
            ("/api/sandbox/run", {}),
            ("/api/sandbox/job/" + "0" * 32 + "/cancel", None),
            ("/api/config/Contest", {}),
            ("/api/submission/job/" + "0" * 32 + "/cancel", None),
            ("/api/actions/run", {}),
            ("/api/actions/job/" + "0" * 32 + "/cancel", None),
        ]
        for path, payload in requests:
            with self.subTest(path=path):
                response = self.client.post(path, json=payload)
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.get_json()["code"], "csrf_failed")

        response = self.client.post(
            "/api/data",
            json={},
            headers={"X-ProbHub-CSRF": "not-the-token"},
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.get_json()["code"], "csrf_failed")

    def test_loopback_same_origin_request_is_allowed(self):
        response = self.client.post(
            "/api/data",
            json={},
            headers={
                **self.csrf_headers,
                "Origin": "http://localhost",
                "Sec-Fetch-Site": "same-origin",
            },
        )
        self.assertEqual(response.status_code, 200)
        self.assertNotEqual(response.get_json().get("code"), "csrf_failed")

    def test_host_origin_referer_and_fetch_metadata_reject_cross_site_requests(self):
        response = self.client.get("/api/subtitles", headers={"Host": "attacker.example"})
        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.get_json()["code"], "invalid_host")

        for header, value in (
            ("Origin", "https://attacker.example"),
            ("Referer", "https://attacker.example/form"),
            ("Sec-Fetch-Site", "cross-site"),
        ):
            with self.subTest(header=header):
                response = self.client.post(
                    "/api/data",
                    json={},
                    headers={**self.csrf_headers, header: value},
                )
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response.get_json()["code"], "cross_origin")

    def test_responses_include_browser_security_headers(self):
        response = self.client.get("/")
        self.assertNotIn("Access-Control-Allow-Origin", response.headers)
        self.assertEqual(response.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(response.headers["X-Frame-Options"], "DENY")
        self.assertEqual(response.headers["Referrer-Policy"], "no-referrer")
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        csp = response.headers["Content-Security-Policy"]
        self.assertIn("object-src 'none'", csp)
        self.assertIn("base-uri 'none'", csp)
        self.assertIn("frame-ancestors 'none'", csp)
        script_policy = csp.split("script-src ", 1)[1].split(";", 1)[0]
        self.assertEqual(script_policy, "'self'")
        self.assertNotIn("'unsafe-eval'", csp)
        self.assertNotIn("cdn.", csp)
        self.assertNotIn("fonts.googleapis.com", csp)
        self.assertIn("font-src 'self'", csp)
        self.assertIn("img-src 'self' data:", csp)

    def test_success_and_rejection_responses_never_grant_cross_origin_access(self):
        responses = [
            self.client.get("/"),
            self.client.get("/webui/assets/app.js"),
            self.client.post(
                "/api/data",
                json={},
                headers={
                    **self.csrf_headers,
                    "Origin": "https://attacker.example",
                },
            ),
        ]
        try:
            self.assertEqual(responses[-1].status_code, 403)
            for response in responses:
                self.assertNotIn("Access-Control-Allow-Origin", response.headers)
        finally:
            for response in responses:
                response.close()

    def test_oversized_upload_returns_structured_413(self):
        response = self.client.post(
            "/api/submission/run",
            data=b"x" * (self.ui.MAX_SUBMISSION_REQUEST_BYTES + 1),
            content_type="application/octet-stream",
            headers=self.csrf_headers,
        )
        self.assertEqual(response.status_code, 413)
        self.assertEqual(response.get_json()["code"], "request_too_large")
        self.assertEqual(
            response.get_json()["max_bytes"],
            self.ui.MAX_SUBMISSION_REQUEST_BYTES,
        )

    def test_chunked_oversized_multipart_upload_returns_structured_413(self):
        boundary = "probhub-security-boundary"
        source = b"x" * (self.ui.MAX_SUBMISSION_REQUEST_BYTES + 1)
        body = (
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"subtitle\"\r\n\r\nContest\r\n"
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"index\"\r\n\r\n0\r\n"
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"source\"; filename=\"answer.cpp\"\r\n"
            "Content-Type: text/plain\r\n\r\n"
        ).encode("ascii") + source + f"\r\n--{boundary}--\r\n".encode("ascii")
        builder = EnvironBuilder(
            path="/api/submission/run",
            method="POST",
            base_url="http://localhost/",
            input_stream=io.BytesIO(body),
            content_type=f"multipart/form-data; boundary={boundary}",
            headers=self.csrf_headers,
        )
        environ = builder.get_environ()
        environ.pop("CONTENT_LENGTH", None)
        environ["wsgi.input_terminated"] = True
        response = self.client.open(environ)
        self.assertEqual(response.status_code, 413, response.get_data(as_text=True))
        self.assertEqual(response.get_json()["code"], "request_too_large")

    def test_markdown_preview_routes_rendered_html_through_sanitizer(self):
        sanitizer_js = (self.ui.WEBUI_ASSET_DIR / "markdown-sanitizer.js").read_text(encoding="utf-8")
        self.assertIn("function sanitizeRenderedMarkdown(html)", sanitizer_js)
        self.assertIn("'script', 'style', 'svg', 'template', 'video', 'xmp'", sanitizer_js)
        self.assertIn("return template.content;", sanitizer_js)
        self.assertNotIn("return template.innerHTML;", sanitizer_js)

        markdown_ts = (ROOT / "webui" / "src" / "utils" / "markdown.ts").read_text(encoding="utf-8")
        self.assertIn("sanitizeRenderedMarkdown(parsedHtml)", markdown_ts)
        self.assertIn("el.replaceChildren(", markdown_ts)
        self.assertNotIn(".innerHTML", markdown_ts)
        self.assertNotIn("dangerouslySetInnerHTML", markdown_ts)

    @unittest.skipUnless(HEADLESS_BROWSER, "Edge, Chrome, or Chromium is required for DOM sanitizer tests")
    def test_markdown_sanitizer_executes_against_malicious_dom(self):
        sanitizer = (self.ui.WEBUI_ASSET_DIR / "markdown-sanitizer.js").read_text(encoding="utf-8")
        malicious = (
            '<img src="https://example.com/image.png" onerror="alert(1)">'
            '<a href="javascript:alert(1)" style="position:fixed">x</a>'
            '<svg><script>alert(1)</script></svg>'
            '<iframe srcdoc="<script>alert(1)</script>"></iframe>'
            '<noscript><img src="/noscript.png" onerror="alert(1)"></noscript>'
            '<xmp><img src="/xmp.png" onerror="alert(1)"></xmp>'
            '<p><a href="https://example.com/safe" target="_blank" rel="opener">outer'
            '<a href="javascript:alert(2)" onclick="alert(2)">inner</a>end</a></p>'
            '<strong>safe formatting</strong>'
        )
        encoded = json.dumps(malicious).replace("</", "<\\/")
        page = (
            "<!doctype html><meta charset=\"utf-8\"><div id=\"result\"></div>"
            "<div id=\"reparsed\"></div><pre id=\"probe\"></pre><script>"
            + sanitizer
            + "function inspect(root) {"
            + "return {"
            + "html: root.innerHTML,"
            + "forbiddenTags: root.querySelectorAll('script,style,svg,iframe,noscript,xmp,template,object').length,"
            + "forbiddenAttributes: root.querySelectorAll('[onerror],[onclick],[style],[srcdoc]').length,"
            + "unsafeLinks: Array.from(root.querySelectorAll('a[href]')).filter(a => a.href.startsWith('javascript:')).length,"
            + "externalImages: Array.from(root.querySelectorAll('img[src]')).filter(img => img.origin !== window.location.origin).length,"
            + "anchors: Array.from(root.querySelectorAll('a')).map(a => ({href: a.getAttribute('href'), target: a.getAttribute('target'), rel: a.getAttribute('rel')})),"
            + "strongText: root.querySelector('strong')?.textContent || ''"
            + "};"
            + "}"
            + f"const result = document.getElementById('result');result.replaceChildren(sanitizeRenderedMarkdown({encoded}));"
            + "const reparsed = document.getElementById('reparsed');reparsed.innerHTML = result.innerHTML;"
            + "document.getElementById('probe').textContent = JSON.stringify({result: inspect(result), reparsed: inspect(reparsed)});"
            + "</script>"
        )
        root = Path(tempfile.mkdtemp())
        try:
            page_path = root / "sanitizer.html"
            profile = root / "profile"
            stdout_path = root / "browser.stdout"
            stderr_path = root / "browser.stderr"
            page_path.write_text(page, encoding="utf-8")
            completed = run_managed_to_files(
                [
                    HEADLESS_BROWSER,
                    "--headless=new",
                    "--disable-gpu",
                    "--disable-background-networking",
                    "--disable-component-update",
                    "--disable-default-apps",
                    "--disable-extensions",
                    "--no-first-run",
                    f"--user-data-dir={profile}",
                    "--dump-dom",
                    page_path.as_uri(),
                ],
                stdout_path=stdout_path,
                stderr_path=stderr_path,
                timeout=60,
                output_limit_bytes=16 * 1024 * 1024,
                process_limit=64,
            )
            browser_stdout = stdout_path.read_text(encoding="utf-8", errors="replace")
            browser_stderr = stderr_path.read_text(encoding="utf-8", errors="replace")
        finally:
            remove_tree_after_handle_release(root)
        self.assertEqual(completed["reason"], "completed", browser_stderr[-2000:])
        self.assertEqual(completed["returncode"], 0, browser_stderr[-2000:])
        match = re.search(r'<pre id="probe">(.*?)</pre>', browser_stdout, re.DOTALL)
        self.assertIsNotNone(match, browser_stdout[-2000:])
        probe = json.loads(html.unescape(match.group(1)))
        for stage in ("result", "reparsed"):
            with self.subTest(stage=stage):
                state = probe[stage]
                self.assertEqual(state["forbiddenTags"], 0)
                self.assertEqual(state["forbiddenAttributes"], 0)
                self.assertEqual(state["unsafeLinks"], 0)
                self.assertEqual(state["externalImages"], 0)
                self.assertEqual(state["strongText"], "safe formatting")
                self.assertIn(
                    {
                        "href": "https://example.com/safe",
                        "target": "_blank",
                        "rel": "noopener noreferrer",
                    },
                    state["anchors"],
                )
                self.assertTrue(any(anchor["href"] is None for anchor in state["anchors"]))
                for forbidden in (
                    "onerror",
                    "onclick",
                    "javascript:",
                    "style=",
                    "<svg",
                    "<script",
                    "<iframe",
                    "<noscript",
                    "<xmp",
                    "srcdoc",
                ):
                    self.assertNotIn(forbidden, state["html"].lower())


if __name__ == "__main__":
    unittest.main()
