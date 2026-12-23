"""SQLite persistence layer for ChelvamRo conversations, messages, documents, and settings."""

from __future__ import annotations

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Iterator

from app.config import DB_PATH, default_settings


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db() -> None:
    with get_conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                mode TEXT NOT NULL DEFAULT 'general',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                mode TEXT NOT NULL DEFAULT 'general',
                provider TEXT,
                model TEXT,
                tools_json TEXT NOT NULL DEFAULT '[]',
                doc_ids_json TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                content_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                stored_path TEXT NOT NULL,
                char_count INTEGER NOT NULL,
                chunk_count INTEGER NOT NULL,
                summary_preview TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS document_chunks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                document_id TEXT NOT NULL,
                chunk_index INTEGER NOT NULL,
                content TEXT NOT NULL,
                FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
            );
            """
        )

        # Ensure default settings keys exist without overwriting user-saved values
        defaults = default_settings()
        for k, v in defaults.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (k, v),
            )


def get_settings() -> dict[str, str]:
    merged = default_settings()
    with get_conn() as conn:
        rows = conn.execute("SELECT key, value FROM settings").fetchall()
    for row in rows:
        merged[row["key"]] = row["value"]
    return merged


def update_settings(updates: dict[str, str]) -> dict[str, str]:
    with get_conn() as conn:
        for k, v in updates.items():
            conn.execute(
                """
                INSERT INTO settings (key, value) VALUES (?, ?)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value
                """,
                (k, str(v)),
            )
    return get_settings()


def create_conversation(title: str = "New Conversation", mode: str = "general") -> dict:
    cid = uuid.uuid4().hex[:12]
    now = _now()
    with get_conn() as conn:
        conn.execute(
            "INSERT INTO conversations (id, title, mode, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (cid, title.strip() or "New Conversation", mode, now, now),
        )
    return {"id": cid, "title": title.strip() or "New Conversation", "mode": mode, "created_at": now, "updated_at": now, "message_count": 0}


def list_conversations() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT c.id, c.title, c.mode, c.created_at, c.updated_at,
                   COUNT(m.id) AS message_count
            FROM conversations c
            LEFT JOIN messages m ON m.conversation_id = c.id
            GROUP BY c.id
            ORDER BY c.updated_at DESC
            """
        ).fetchall()
    return [dict(r) for r in rows]


def get_conversation(cid: str) -> dict | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM conversations WHERE id = ?", (cid,)).fetchone()
        if not row:
            return None
        messages = conn.execute(
            "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC",
            (cid,),
        ).fetchall()
    data = dict(row)
    data["messages"] = [_format_message(m) for m in messages]
    return data


def update_conversation(cid: str, title: str | None = None, mode: str | None = None) -> dict | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM conversations WHERE id = ?", (cid,)).fetchone()
        if not row:
            return None
        new_title = title.strip() if title and title.strip() else row["title"]
        new_mode = mode if mode else row["mode"]
        now = _now()
        conn.execute(
            "UPDATE conversations SET title = ?, mode = ?, updated_at = ? WHERE id = ?",
            (new_title, new_mode, now, cid),
        )
    return get_conversation(cid)


def delete_conversation(cid: str) -> bool:
    with get_conn() as conn:
        cur = conn.execute("DELETE FROM conversations WHERE id = ?", (cid,))
    return cur.rowcount > 0


def _format_message(row: sqlite3.Row) -> dict:
    try:
        tools = json.loads(row["tools_json"] or "[]")
    except json.JSONDecodeError:
        tools = []
    try:
        doc_ids = json.loads(row["doc_ids_json"] or "[]")
    except json.JSONDecodeError:
        doc_ids = []
    return {
        "id": row["id"],
        "conversation_id": row["conversation_id"],
        "role": row["role"],
        "content": row["content"],
        "mode": row["mode"],
        "provider": row["provider"],
        "model": row["model"],
        "tools": tools,
        "doc_ids": doc_ids,
        "created_at": row["created_at"],
    }


def add_message(
    conversation_id: str,
    role: str,
    content: str,
    mode: str = "general",
    provider: str | None = None,
    model: str | None = None,
    tools: list[dict] | None = None,
    doc_ids: list[str] | None = None,
) -> dict:
    mid = uuid.uuid4().hex[:12]
    now = _now()
    tools_json = json.dumps(tools or [])
    doc_ids_json = json.dumps(doc_ids or [])
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO messages
                (id, conversation_id, role, content, mode, provider, model, tools_json, doc_ids_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (mid, conversation_id, role, content, mode, provider, model, tools_json, doc_ids_json, now),
        )
        conn.execute(
            "UPDATE conversations SET updated_at = ?, mode = ? WHERE id = ?",
            (now, mode, conversation_id),
        )
    return {
        "id": mid,
        "conversation_id": conversation_id,
        "role": role,
        "content": content,
        "mode": mode,
        "provider": provider,
        "model": model,
        "tools": tools or [],
        "doc_ids": doc_ids or [],
        "created_at": now,
    }


def save_document(
    doc_id: str,
    filename: str,
    content_type: str,
    size_bytes: int,
    stored_path: str,
    char_count: int,
    chunks: list[str],
    summary_preview: str,
) -> dict:
    now = _now()
    with get_conn() as conn:
        conn.execute(
            """
            INSERT INTO documents
                (id, filename, content_type, size_bytes, stored_path, char_count, chunk_count, summary_preview, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (doc_id, filename, content_type, size_bytes, stored_path, char_count, len(chunks), summary_preview, now),
        )
        for idx, chunk in enumerate(chunks):
            conn.execute(
                "INSERT INTO document_chunks (document_id, chunk_index, content) VALUES (?, ?, ?)",
                (doc_id, idx, chunk),
            )
    return {
        "id": doc_id,
        "filename": filename,
        "content_type": content_type,
        "size_bytes": size_bytes,
        "char_count": char_count,
        "chunk_count": len(chunks),
        "summary_preview": summary_preview,
        "created_at": now,
    }


def list_documents() -> list[dict]:
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT id, filename, content_type, size_bytes, char_count, chunk_count, summary_preview, created_at
            FROM documents
            ORDER BY created_at DESC
            """
        ).fetchall()
    return [dict(r) for r in rows]


def get_document(doc_id: str) -> dict | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
        if not row:
            return None
        chunks = conn.execute(
            "SELECT chunk_index, content FROM document_chunks WHERE document_id = ? ORDER BY chunk_index ASC",
            (doc_id,),
        ).fetchall()
    data = dict(row)
    data["chunks"] = [dict(c) for c in chunks]
    return data


def delete_document(doc_id: str) -> dict | None:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
        if not row:
            return None
        conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
    return dict(row)


def get_chunks_for_docs(doc_ids: list[str] | None = None) -> list[dict]:
    with get_conn() as conn:
        if doc_ids:
            placeholders = ",".join("?" for _ in doc_ids)
            rows = conn.execute(
                f"""
                SELECT dc.document_id, d.filename, dc.chunk_index, dc.content
                FROM document_chunks dc
                JOIN documents d ON d.id = dc.document_id
                WHERE dc.document_id IN ({placeholders})
                ORDER BY d.created_at DESC, dc.chunk_index ASC
                """,
                doc_ids,
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT dc.document_id, d.filename, dc.chunk_index, dc.content
                FROM document_chunks dc
                JOIN documents d ON d.id = dc.document_id
                ORDER BY d.created_at DESC, dc.chunk_index ASC
                """
            ).fetchall()
    return [dict(r) for r in rows]
