from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ALLOWED_HOSTS = ("127.0.0.1:4173", "localhost:4173")
ALLOWED_ORIGINS = ("http://127.0.0.1:4173", "http://localhost:4173")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(Path(__file__).resolve().parent), **kwargs)

    def send_json(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/knowledge":
            if self.headers.get("Host") not in ALLOWED_HOSTS:
                self.send_json(403, {"error": "Origen no permitido."})
                return
            try:
                request = Request("http://127.0.0.1:8787/api/knowledge", method="GET")
                with urlopen(request, timeout=15) as response:
                    self.send_json(response.status, json.load(response))
            except HTTPError as error:
                try:
                    self.send_json(error.code, json.load(error))
                except (ValueError, OSError):
                    self.send_json(503, {"error": "Workers AI no está disponible."})
            except (URLError, TimeoutError, OSError):
                self.send_json(
                    503,
                    {"error": "No hay conexión con Workers AI. Ejecuta npm run dev:ai-demo."},
                )
            return
        super().do_GET()

    def do_POST(self):
        if self.path != "/api/chat":
            self.send_json(404, {"error": "Ruta no encontrada."})
            return
        if self.headers.get("Host") not in ALLOWED_HOSTS or self.headers.get("Origin") not in ALLOWED_ORIGINS:
            self.send_json(403, {"error": "Origen no permitido."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16384:
                self.send_json(413, {"error": "Consulta demasiado grande."})
                return
            data = self.rfile.read(length)
            request = Request(
                "http://127.0.0.1:8787/api/chat",
                data=data,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urlopen(request, timeout=120) as response:
                self.send_json(response.status, json.load(response))
        except HTTPError as error:
            try:
                self.send_json(error.code, json.load(error))
            except (ValueError, OSError):
                self.send_json(503, {"error": "Workers AI no está disponible."})
        except (URLError, TimeoutError, OSError):
            self.send_json(
                503,
                {"error": "No hay conexión con Workers AI. Inicia el servidor con npm run dev:ai-demo."},
            )
        except ValueError:
            self.send_json(400, {"error": "Consulta inválida."})


if __name__ == "__main__":
    print("Vista previa local: http://127.0.0.1:4173", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 4173), Handler).serve_forever()
