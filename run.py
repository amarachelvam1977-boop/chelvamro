"""Launcher for ChelvamRo AI Agent."""

import os
import uvicorn


if __name__ == "__main__":
    host = os.getenv("CHELVAMRO_HOST", "127.0.0.1")
    port = int(os.getenv("PORT") or os.getenv("CHELVAMRO_PORT", "8000"))
    reload_mode = os.getenv("CHELVAMRO_RELOAD", "true").lower() in ("1", "true", "yes")
    print(f"Starting ChelvamRo AI Agent on http://{host}:{port}")
    uvicorn.run("app.main:app", host=host, port=port, reload=reload_mode)
