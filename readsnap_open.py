"""ReadSnap 오른쪽 버튼 열기: 고른 폴더 하나를 내 PC 안(127.0.0.1)에서만 읽기 전용으로 ReadSnap 창에 건네준다.

실행: pythonw readsnap_open.py <폴더 또는 파일 경로>   (메뉴등록.ps1이 오른쪽 버튼 메뉴에 이 명령을 넣는다)
파일을 옮기거나 지우는 코드는 없다. 받는 요청은 GET(읽기)과 폴더 추가용 POST /add(비밀 키 필요)뿐이다.
"""
import ctypes
import json
import logging
import os
import re
import secrets
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = 47311  # 고정: 창마다 주소가 같아야 글꼴·읽던 위치(localStorage)가 이어진다
IDLE_SEC = 180
APP = Path(__file__).resolve().parent
APP_FILES = {"/index.html": "text/html", "/app.js": "text/javascript", "/core.js": "text/javascript", "/style.css": "text/css", "/icon.svg": "image/svg+xml"}
EXTS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".avif", ".ico",  # core.js kindOf와 같은 목록
        ".txt", ".log", ".csv", ".md", ".markdown", ".zip", ".cbz"}
HOME = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "ReadSnap"


def target(path: str) -> tuple[Path, str]:
    p = Path(path)
    return (p, "") if p.is_dir() else (p.parent, p.name)


def listing(folder: Path) -> list[str]:
    return [f.name for f in folder.iterdir() if f.is_file() and f.suffix.lower() in EXTS]


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False  # Windows에선 True면 두 번째 실행도 같은 포트에 붙어 요청이 갈라진다

    def __init__(self, port: int):
        super().__init__(("127.0.0.1", port), Handler)
        self.port = self.server_address[1]
        self.key = secrets.token_urlsafe(24)
        self.shares: dict[str, tuple[Path, str, set[str]]] = {}
        self.last = time.monotonic()

    def add(self, folder: Path, start: str) -> str:
        token = secrets.token_urlsafe(16)
        self.shares[token] = (folder, start, set(listing(folder)))
        return token

    def url(self, token: str) -> str:
        return f"http://127.0.0.1:{self.port}/index.html?src={token}"


class Handler(BaseHTTPRequestHandler):
    server: Server

    def log_message(self, fmt, *args):  # 기본은 콘솔에 매 요청을 찍는다: pythonw에선 콘솔이 없어 끈다
        pass

    def send(self, code: int, body: bytes = b"", ctype: str = "text/plain; charset=utf-8"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def host_ok(self) -> bool:  # 다른 도메인이 127.0.0.1로 둔갑해 읽는 것(DNS 리바인딩)을 막는다
        self.server.last = time.monotonic()
        return self.headers.get("Host") == f"127.0.0.1:{self.server.port}"

    def do_GET(self):
        if not self.host_ok():
            return self.send(403)
        path = urllib.parse.urlparse(self.path).path
        if path in APP_FILES:
            return self.send(200, (APP / path[1:]).read_bytes(), APP_FILES[path] + "; charset=utf-8")
        if path == "/ping":
            return self.send(204)
        parts = path.split("/")  # /s/<token>/list  또는  /s/<token>/f/<이름>
        share = self.server.shares.get(parts[2]) if len(parts) > 3 and parts[1] == "s" else None
        if share and parts[3:] == ["list"]:
            data = {"title": share[0].name, "start": share[1], "names": sorted(share[2])}
            return self.send(200, json.dumps(data, ensure_ascii=False).encode("utf-8"), "application/json")
        name = urllib.parse.unquote(parts[4]) if share and len(parts) == 5 and parts[3] == "f" else None
        if name in (share[2] if share else ()):  # 목록에 있는 이름만: ../ 같은 경로는 목록에 없다
            return self.send_file(share[0] / name)
        self.send(404)

    def send_file(self, file: Path):
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(file.stat().st_size))
        self.end_headers()
        with file.open("rb") as f:
            shutil.copyfileobj(f, self.wfile)

    def do_POST(self):
        if not self.host_ok() or self.path != "/add":
            return self.send(403)
        req = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
        if not secrets.compare_digest(str(req.get("key", "")), self.server.key):
            return self.send(403)
        token = self.server.add(*target(req["path"]))
        self.send(200, json.dumps({"token": token, "url": self.server.url(token)}).encode(), "application/json")


def ask_running(path: str) -> str | None:
    """이미 떠 있는 ReadSnap 서버에 폴더를 추가하고 창 주소를 받는다. 없으면 None."""
    try:
        key = (HOME / "key").read_text(encoding="utf-8")
        body = json.dumps({"key": key, "path": path}).encode()
        req = urllib.request.Request(f"http://127.0.0.1:{PORT}/add", data=body, method="POST")
        with urllib.request.urlopen(req, timeout=3) as r:
            url = json.loads(r.read())["url"]
        return url if safe_url(url) else None
    except (OSError, ValueError, KeyError, TypeError):
        return None


def safe_url(url) -> bool:  # 받은 주소는 cmd로 넘어가므로 우리 창 주소 모양만 믿는다
    return isinstance(url, str) and re.fullmatch(rf"http://127\.0\.0\.1:{PORT}/index\.html\?src=[A-Za-z0-9_-]+", url) is not None


def idle_over(srv, gap: float) -> bool:
    now = time.monotonic()
    if gap > 60:  # PC가 절전에서 깨어남: 그동안 창이 신호를 못 보냈으니 다시 기다린다
        srv.last = now
    return now - srv.last >= IDLE_SEC


def open_window(url: str):
    subprocess.Popen(["cmd", "/c", "start", "", "chrome", "--app=" + url], creationflags=subprocess.CREATE_NO_WINDOW)


def run_server(path: str) -> Server:
    srv = Server(PORT)  # 포트가 이미 쓰이면 OSError
    HOME.mkdir(parents=True, exist_ok=True)
    (HOME / "key").write_text(srv.key, encoding="utf-8")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    open_window(srv.url(srv.add(*target(path))))
    return srv


def main(path: str) -> None:
    url = ask_running(path)
    if url:
        return open_window(url)
    try:
        srv = run_server(path)
    except OSError:  # 거의 동시에 두 번 실행된 경우: 먼저 뜬 서버에 다시 부탁한다
        url = ask_running(path)
        if not url:
            raise RuntimeError(f"포트 {PORT}를 다른 프로그램이 쓰고 있습니다") from None
        return open_window(url)
    prev = time.monotonic()
    while True:
        time.sleep(15)
        gap, prev = time.monotonic() - prev, time.monotonic()
        if idle_over(srv, gap):
            break
    srv.shutdown()


if __name__ == "__main__":
    HOME.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(filename=HOME / "server.log", encoding="utf-8", level=logging.INFO, format="%(asctime)s %(message)s")
    try:
        if len(sys.argv) != 2 or not Path(sys.argv[1]).exists():
            raise RuntimeError(f"열 경로가 없습니다: {sys.argv[1:]}")
        main(sys.argv[1])
    except Exception as e:
        logging.exception("ReadSnap 열기 실패")
        ctypes.windll.user32.MessageBoxW(None, f"{e}\n\n기록: {HOME / 'server.log'}", "ReadSnap 열기 실패", 0x10)
        sys.exit(1)
