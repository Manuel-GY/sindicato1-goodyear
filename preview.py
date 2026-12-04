from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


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

    def do_POST(self):
        if self.path != "/api/chat":
            self.send_json(404, {"error": "Ruta no encontrada."})
            return
        if self.headers.get("Host") not in ("127.0.0.1:4173", "localhost:4173") or self.headers.get("Origin") not in (
            "http://127.0.0.1:4173", "http://localhost:4173"
        ):
            self.send_json(403, {"error": "Origen no permitido."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length <= 16384:
                self.send_json(413, {"error": "Consulta demasiado grande."})
                return
            data = self.rfile.read(length)
            # The demo worker uses synthetic context, never the PDFs stored locally.
            request = Request(
                "http://127.0.0.1:8787/api/chat", data=data,
                headers={"Content-Type": "application/json"}, method="POST"
            )
            with urlopen(request, timeout=120) as response:
                self.send_json(response.status, json.load(response))
        except HTTPError as error:
            try:
                self.send_json(error.code, json.load(error))
            except (ValueError, OSError):
                self.send_json(503, {"error": "Workers AI no está disponible."})
        except (URLError, TimeoutError, OSError):
            self.send_json(503, {"error": "No hay conexión con Workers AI. Inicia el servidor de IA de prueba."})
        except ValueError:
            self.send_json(400, {"error": "Consulta inválida."})


if __name__ == "__main__":
    print("Vista previa local: http://127.0.0.1:4173", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 4173), Handler).serve_forever()
