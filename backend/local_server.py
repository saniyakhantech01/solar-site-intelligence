"""Local-only entrypoint serving the compiled UI and API on one loopback port."""
import errno
import socket
import sys
from pathlib import Path

import uvicorn
from fastapi.staticfiles import StaticFiles
from starlette.middleware.exceptions import ExceptionMiddleware

from app.main import app as api

dist = Path(__file__).resolve().parents[1] / "frontend" / "dist"
if not (dist / "index.html").is_file():
    raise SystemExit("Frontend build missing. Run npm run build inside frontend first.")

static = ExceptionMiddleware(StaticFiles(directory=dist, html=True))


async def app(scope, receive, send):
    path = scope.get("path", "")
    if scope["type"] == "http" and not path.startswith(("/api/", "/docs", "/redoc", "/openapi.json")):
        await static(scope, receive, send)
    else:
        await api(scope, receive, send)


if __name__ == "__main__":
    with socket.socket() as listener:
        try:
            listener.bind(("127.0.0.1", 5173))
        except OSError as exc:
            if exc.errno != errno.EADDRINUSE:
                sys.exit(f"Cannot open localhost: {exc}. Run from macOS Terminal outside a restricted sandbox.")
            listener.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{listener.getsockname()[1]}"
        print(f"\nSolarSite Intelligence  {url}\nHealth check  {url}/api/v1/health\nKeep Terminal open. Press Ctrl+C to stop.\n",flush=True)
        uvicorn.Server(uvicorn.Config(app)).run(sockets=[listener])
