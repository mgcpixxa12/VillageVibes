"""Double-click Launch Village Vibes.bat on Windows."""
import http.server
import socketserver
import webbrowser
import threading
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
os.chdir(ROOT)
HOST = '127.0.0.1'

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

class Server(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True

def main():
    server = None
    for port in range(8000, 8011):
        try:
            server = Server((HOST, port), Handler)
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit('All local ports 8000–8010 are unavailable. Close other local servers and retry.')
    url = f'http://{HOST}:{server.server_port}/'
    with server:
        print(f'Village Vibes local server\nServing: {ROOT}\nOpening: {url}\nKeep this window open while using the app. Ctrl+C stops the server.', flush=True)
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print('\nServer stopped.')

if __name__ == '__main__':
    main()
