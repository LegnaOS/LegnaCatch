"""HTTPS fixture for www.douyin.com: page state, signed-API response and media."""
import argparse, json, ssl, sys, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

MEDIA = {
    "/media/high.mp4": (b"LEGNA-HIGH-MP4-" * 64, "video/mp4"),
    "/media/play.mp4": (b"LEGNA-PLAY-MP4-" * 64, "video/mp4"),
    "/media/low.mp4": (b"LEGNA-LOW-MP4-" * 64, "video/mp4"),
    "/media/p1.jpg": (b"LEGNA-IMAGE-1" * 32, "image/jpeg"),
    "/media/p2.png": (b"LEGNA-IMAGE-2" * 32, "image/png"),
    "/media/live.mp4": (b"LEGNA-LIVE-MP4-" * 64, "video/mp4"),
}

PAGE = """<!doctype html><html><head><meta charset="utf-8"><title>Douyin Fixture</title></head><body>
<h1>fixture</h1>
<script>
window._ROUTER_DATA = {"loaderData":{"video_(id)/page":{"videoInfoRes":{"item_list":[
 {"aweme_id":"7123456789012345699","desc":"测试视频","author":{"nickname":"测试作者"},
  "video":{"bit_rate":[
    {"bit_rate":500,"play_addr":{"url_list":["https://www.douyin.com/media/low.mp4"]}},
    {"bit_rate":2000,"play_addr":{"url_list":["https://www.douyin.com/media/high.mp4"]}}],
   "play_addr":{"url_list":["https://www.douyin.com/media/play.mp4"]}}}
]}}}};
window.__legnaFetchDone = fetch('/aweme/v1/web/aweme/detail/?aweme_id=7123456789012345700')
  .then(r => r.json()).then(j => { window.__legnaFetchJson = j; return true; }).catch(e => String(e));
</script>
</body></html>"""

DETAIL = {"aweme_detail": {
    "aweme_id": "7123456789012345700", "desc": "图集测试", "author": {"nickname": "测试作者"},
    "images": [
        {"url_list": ["https://www.douyin.com/media/p1.jpg"]},
        {"url_list": ["https://www.douyin.com/media/p2.png"],
         "video": {"play_addr": {"url_list": ["https://www.douyin.com/media/live.mp4"]}}}
    ]}}

lock = threading.Lock()
LOG_PATH = Path("/dev/null")


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *args):
        pass

    def record(self):
        with lock, open(LOG_PATH, "a") as fh:
            fh.write(json.dumps({
                "path": self.path,
                "referer": self.headers.get("Referer"),
                "origin": self.headers.get("Origin"),
                "range": self.headers.get("Range"),
            }, ensure_ascii=False) + "\n")

    def body(self, data, ctype, status=200):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.record()
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            return self.body(PAGE.encode(), "text/html; charset=utf-8")
        if path.startswith("/aweme/v1/web/aweme/detail"):
            return self.body(json.dumps(DETAIL, ensure_ascii=False).encode(), "application/json")
        if path in MEDIA:
            data, ctype = MEDIA[path]
            return self.body(data, ctype)
        return self.body(b"not found", "text/plain", 404)


def main():
    global LOG_PATH
    parser = argparse.ArgumentParser()
    parser.add_argument("--workdir", required=True)
    parser.add_argument("--port", type=int, default=0)
    args = parser.parse_args()
    work = Path(args.workdir)
    LOG_PATH = work / "requests.log"
    LOG_PATH.write_text("")
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(str(work / "cert.pem"), str(work / "key.pem"))
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    srv.socket = ctx.wrap_socket(srv.socket, server_side=True)
    (work / "server.port").write_text(str(srv.server_address[1]))
    print(f"fixture https 127.0.0.1:{srv.server_address[1]}", flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
