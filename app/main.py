"""FastAPI server for ChelvamRo AI Agent."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app import db
from app.agent import run_agent
from app.config import ALLOWED_PROVIDERS, STATIC_DIR, public_settings
from app.documents import (
    ALLOWED_EXTENSIONS,
    MAX_UPLOAD_BYTES,
    chunk_text,
    extract_text,
    store_upload_file,
)
from app.llm import test_connection
from app.modes import get_mode, list_modes


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.init_db()
    yield


app = FastAPI(
    title="ChelvamRo AI Agent",
    description="Multi-mode AI assistant with configurable LLMs, web research, coding help, business support, and document analysis.",
    version="1.0.0",
    lifespan=lifespan,
)


# ---------- Pydantic Schemas ----------

class ConversationCreate(BaseModel):
    title: Optional[str] = "New Conversation"
    mode: Optional[str] = "general"


class ConversationUpdate(BaseModel):
    title: Optional[str] = None
    mode: Optional[str] = None


class ChatRequest(BaseModel):
    conversation_id: Optional[str] = None
    message: str = Field(..., min_length=1, max_length=20000)
    mode: Optional[str] = "general"
    use_web_search: bool = False
    doc_ids: list[str] = Field(default_factory=list)


class SettingsUpdate(BaseModel):
    provider: Optional[str] = None
    gemini_api_key: Optional[str] = None
    gemini_model: Optional[str] = None
    openai_api_key: Optional[str] = None
    openai_base_url: Optional[str] = None
    openai_model: Optional[str] = None
    ollama_base_url: Optional[str] = None
    ollama_model: Optional[str] = None
    temperature: Optional[float] = None
    custom_instructions: Optional[str] = None
    clear_gemini_key: bool = False
    clear_openai_key: bool = False


# ---------- System / Metadata ----------

@app.get("/api/health")
async def health():
    settings = db.get_settings()
    pub = public_settings(settings)
    return {
        "status": "ok",
        "agent_name": pub["agent_name"],
        "active_provider": pub["active_provider"],
        "active_model": pub["active_model"],
    }


@app.get("/api/modes")
async def get_modes():
    return {"modes": list_modes()}


# ---------- Settings ----------

@app.get("/api/settings")
async def read_settings():
    return public_settings(db.get_settings())


@app.put("/api/settings")
async def save_settings(payload: SettingsUpdate):
    updates: dict[str, str] = {}
    if payload.provider is not None:
        prov = payload.provider.strip().lower()
        if prov not in ALLOWED_PROVIDERS:
            raise HTTPException(status_code=400, detail=f"Invalid provider: {prov}")
        updates["provider"] = prov

    if payload.clear_gemini_key:
        updates["gemini_api_key"] = ""
    elif payload.gemini_api_key is not None and payload.gemini_api_key.strip():
        updates["gemini_api_key"] = payload.gemini_api_key.strip()

    if payload.gemini_model is not None and payload.gemini_model.strip():
        updates["gemini_model"] = payload.gemini_model.strip()

    if payload.clear_openai_key:
        updates["openai_api_key"] = ""
    elif payload.openai_api_key is not None and payload.openai_api_key.strip():
        updates["openai_api_key"] = payload.openai_api_key.strip()

    if payload.openai_base_url is not None and payload.openai_base_url.strip():
        updates["openai_base_url"] = payload.openai_base_url.strip().rstrip("/")

    if payload.openai_model is not None and payload.openai_model.strip():
        updates["openai_model"] = payload.openai_model.strip()

    if payload.ollama_base_url is not None and payload.ollama_base_url.strip():
        updates["ollama_base_url"] = payload.ollama_base_url.strip().rstrip("/")

    if payload.ollama_model is not None and payload.ollama_model.strip():
        updates["ollama_model"] = payload.ollama_model.strip()

    if payload.temperature is not None:
        updates["temperature"] = str(max(0.0, min(2.0, payload.temperature)))

    if payload.custom_instructions is not None:
        updates["custom_instructions"] = payload.custom_instructions.strip()

    updated = db.update_settings(updates)
    return public_settings(updated)


@app.post("/api/settings/test")
async def test_settings():
    return await test_connection(db.get_settings())


# ---------- Conversations ----------

@app.get("/api/conversations")
async def list_convs():
    return {"conversations": db.list_conversations()}


@app.post("/api/conversations")
async def create_conv(payload: ConversationCreate):
    mode = get_mode(payload.mode).id
    conv = db.create_conversation(title=payload.title or "New Conversation", mode=mode)
    return conv


@app.get("/api/conversations/{conversation_id}")
async def read_conv(conversation_id: str):
    conv = db.get_conversation(conversation_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


@app.patch("/api/conversations/{conversation_id}")
async def patch_conv(conversation_id: str, payload: ConversationUpdate):
    mode_id = get_mode(payload.mode).id if payload.mode else None
    conv = db.update_conversation(conversation_id, title=payload.title, mode=mode_id)
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return conv


@app.delete("/api/conversations/{conversation_id}")
async def remove_conv(conversation_id: str):
    ok = db.delete_conversation(conversation_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Conversation not found")
    return {"deleted": True, "id": conversation_id}


# ---------- Chat ----------

@app.post("/api/chat")
async def chat(payload: ChatRequest):
    mode = get_mode(payload.mode).id
    cid = payload.conversation_id
    if not cid:
        created = db.create_conversation(title="New Conversation", mode=mode)
        cid = created["id"]
    elif not db.get_conversation(cid):
        raise HTTPException(status_code=404, detail="Conversation not found")

    result = await run_agent(
        conversation_id=cid,
        user_message=payload.message.strip(),
        mode_id=mode,
        use_web_search=payload.use_web_search,
        doc_ids=payload.doc_ids,
    )
    return result


# ---------- Documents ----------

@app.get("/api/documents")
async def list_docs():
    return {"documents": db.list_documents()}


@app.post("/api/documents")
async def upload_doc(file: UploadFile = File(...)):
    filename = file.filename or "untitled.txt"
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Upload PDF, DOCX, TXT, MD, CSV, JSON, or common code files.",
        )

    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="File exceeds 15 MB limit.")

    try:
        text = extract_text(filename, raw_bytes)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Could not extract text from file: {exc}")

    text = text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="No readable text was found in this file.")

    chunks = chunk_text(text)
    doc_id, saved_path, safe_name = store_upload_file(filename, raw_bytes)
    preview = text[:240].replace("\n", " ").strip()
    if len(text) > 240:
        preview += "..."

    doc = db.save_document(
        doc_id=doc_id,
        filename=safe_name,
        content_type=file.content_type or "application/octet-stream",
        size_bytes=len(raw_bytes),
        stored_path=str(saved_path),
        char_count=len(text),
        chunks=chunks,
        summary_preview=preview,
    )
    return doc


@app.get("/api/documents/{doc_id}")
async def get_doc(doc_id: str):
    doc = db.get_document(doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    # Do not expose server filesystem path unnecessarily
    doc.pop("stored_path", None)
    return doc


@app.delete("/api/documents/{doc_id}")
async def remove_doc(doc_id: str):
    removed = db.delete_document(doc_id)
    if not removed:
        raise HTTPException(status_code=404, detail="Document not found")
    stored = Path(removed["stored_path"])
    if stored.exists():
        try:
            stored.unlink()
        except OSError:
            pass
    return {"deleted": True, "id": doc_id}


# ---------- Static Web UI ----------

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/")
async def index():
    index_file = STATIC_DIR / "index.html"
    if not index_file.exists():
        return JSONResponse({"message": "ChelvamRo API is running. UI not found."}, status_code=200)
    return FileResponse(str(index_file))
