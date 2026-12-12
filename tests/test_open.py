# readsnap_open.py 검사. 실행: python tests/test_open.py  (ReadSnap 폴더에서)
import json
import urllib.parse
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import readsnap_open as R  # noqa: E402


def make_folder(root: Path) -> Path:
    d = root / "만화 1권"
    d.mkdir()
    for n in ["p10.jpg", "p2.jpg", "p1.PNG", "소설.txt", "책.zip", "메모.docx"]:
        (d / n).write_bytes(n.encode("utf-8"))
    (d / "하위폴더.jpg").mkdir()
    return d


class TargetTest(unittest.TestCase):
    def test_folder_and_file(self):
        with tempfile.TemporaryDirectory() as t:
            d = make_folder(Path(t))
            self.assertEqual(R.target(str(d)), (d, ""))
            self.assertEqual(R.target(str(d / "p2.jpg")), (d, "p2.jpg"))

    def test_listing_only_known_files(self):
        with tempfile.TemporaryDirectory() as t:
            d = make_folder(Path(t))
            self.assertEqual(sorted(R.listing(d)), sorted(["p10.jpg", "p2.jpg", "p1.PNG", "소설.txt", "책.zip"]))


class SafetyTest(unittest.TestCase):
    def test_only_own_window_url(self):
        # 다른 프로그램이 47311을 차지하고 이상한 주소를 돌려줘도 cmd로 넘기지 않는다(리뷰 지적 1)
        self.assertTrue(R.safe_url("http://127.0.0.1:47311/index.html?src=Ab_c-9"))
        for bad in ["x & evil.exe", "http://127.0.0.1:47311/index.html?src=a&b", "http://evil/index.html?src=a", ""]:
            self.assertFalse(R.safe_url(bad), bad)

    def test_idle_survives_pc_sleep(self):
        # 절전에서 깨면 오래 멈춘 것처럼 보이므로 창이 신호를 다시 보낼 시간을 준다(리뷰 지적 2)
        srv = type("S", (), {})()
        srv.last = R.time.monotonic() - 10_000
        self.assertFalse(R.idle_over(srv, gap=3600))
        srv.last = R.time.monotonic() - 10_000
        self.assertTrue(R.idle_over(srv, gap=15))


class ServerTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = make_folder(Path(self.tmp.name))
        self.srv = R.Server(0)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.token = self.srv.add(self.dir, "p2.jpg")
        self.base = f"http://127.0.0.1:{self.srv.port}"

    def tearDown(self):
        self.srv.shutdown()
        self.srv.server_close()
        self.tmp.cleanup()

    def get(self, path, headers=None):
        req = urllib.request.Request(self.base + path, headers=headers or {})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, b""

    def test_app_page(self):
        code, body = self.get("/index.html")
        self.assertEqual(code, 200)
        self.assertIn(b"app.js", body)
        self.assertEqual(self.get("/icon.svg")[0], 200)

    def test_list_json(self):
        code, body = self.get(f"/s/{self.token}/list")
        data = json.loads(body)
        self.assertEqual((code, data["title"], data["start"]), (200, "만화 1권", "p2.jpg"))
        self.assertIn("소설.txt", data["names"])

    def test_file_bytes(self):
        name = urllib.parse.quote("소설.txt")
        self.assertEqual(self.get(f"/s/{self.token}/f/{name}"), (200, "소설.txt".encode("utf-8")))

    def test_refuses(self):
        for path in [f"/s/{self.token}/f/메모.docx", f"/s/{self.token}/f/..%5Cx.jpg", f"/s/{self.token}/f/../app.js",
                     "/s/wrong/list", "/s/wrong/f/p1.PNG", "/readsnap_open.py"]:
            self.assertEqual(self.get(urllib.parse.quote(path, safe="/%"))[0], 404, path)
        self.assertEqual(self.get("/index.html", {"Host": "evil.example:47311"})[0], 403)

    def test_second_server_same_port_refused(self):
        # 두 번째 실행이 같은 포트에 또 붙으면 요청이 두 서버로 갈라져 사진이 404가 된다(12-12 실제 증상)
        with self.assertRaises(OSError):
            R.Server(self.srv.port)

    def test_add_needs_key(self):
        def post(key):
            body = json.dumps({"key": key, "path": str(self.dir)}).encode()
            req = urllib.request.Request(self.base + "/add", data=body, method="POST")
            try:
                with urllib.request.urlopen(req) as r:
                    return r.status, json.loads(r.read())
            except urllib.error.HTTPError as e:
                return e.code, None
        self.assertEqual(post("wrong")[0], 403)
        code, data = post(self.srv.key)
        self.assertEqual(code, 200)
        self.assertEqual(self.get(f"/s/{data['token']}/list")[0], 200)


if __name__ == "__main__":
    unittest.main()
