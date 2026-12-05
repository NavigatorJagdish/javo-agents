"""Exercise the exported public workspace through an isolated loopback server."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import subprocess
import threading

repo = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


if __name__ == '__main__':
    handler = partial(QuietHandler, directory=str(repo / 'apps/website/out'))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            env = dict(os.environ, JAVO_WEBSITE_URL=f'http://127.0.0.1:{server.server_port}')
            result = subprocess.run(['node', str(repo / 'scripts/website-workspace-smoke.cjs')],
                                    env=env, check=False, timeout=120)
        finally:
            server.shutdown()
            thread.join(timeout=5)
    raise SystemExit(result.returncode)
