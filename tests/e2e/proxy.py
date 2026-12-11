"""Minimal CONNECT proxy: lets Chrome load https://www.douyin.com from the local fixture."""
import argparse, socket, threading
from pathlib import Path


def pipe(src, dst):
    try:
        while True:
            data = src.recv(65536)
            if not data:
                break
            dst.sendall(data)
    except OSError:
        pass
    finally:
        for sock in (src, dst):
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


def handle(client, upstream_addr):
    try:
        client.settimeout(10)
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = client.recv(4096)
            if not chunk:
                return
            buf += chunk
        if not buf.split(b"\r\n", 1)[0].startswith(b"CONNECT"):
            client.sendall(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n")
            return
        upstream = socket.create_connection(upstream_addr, timeout=10)
        client.sendall(b"HTTP/1.1 200 Connection established\r\n\r\n")
        client.settimeout(None)
        upstream.settimeout(None)
        threading.Thread(target=pipe, args=(client, upstream), daemon=True).start()
        threading.Thread(target=pipe, args=(upstream, client), daemon=True).start()
    except OSError:
        try:
            client.close()
        except OSError:
            pass


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--workdir", required=True)
    parser.add_argument("--listen", type=int, default=0)
    parser.add_argument("--upstream", type=int, required=True)
    args = parser.parse_args()
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("127.0.0.1", args.listen))
    srv.listen(64)
    port = srv.getsockname()[1]
    Path(args.workdir, "proxy.port").write_text(str(port))
    print(f"proxy 127.0.0.1:{port} -> 127.0.0.1:{args.upstream}", flush=True)
    while True:
        client, _ = srv.accept()
        threading.Thread(target=handle, args=(client, ("127.0.0.1", args.upstream)), daemon=True).start()


if __name__ == "__main__":
    main()
