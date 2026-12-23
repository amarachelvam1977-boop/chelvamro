"""Document ingestion, text extraction, chunking, and keyword retrieval for ChelvamRo."""

from __future__ import annotations

import io
import math
import re
import uuid
from collections import Counter
from pathlib import Path

from app.config import UPLOAD_DIR
from app.db import get_chunks_for_docs

MAX_UPLOAD_BYTES = 15 * 1024 * 1024  # 15 MB

TEXT_EXTENSIONS = {
    ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".yaml", ".yml",
    ".xml", ".html", ".htm", ".log", ".ini", ".cfg", ".env",
    ".py", ".js", ".ts", ".jsx", ".tsx", ".java", ".go", ".rs", ".c",
    ".cpp", ".h", ".cs", ".rb", ".php", ".sql", ".sh", ".css", ".scss",
}

ALLOWED_EXTENSIONS = TEXT_EXTENSIONS | {".pdf", ".docx"}

STOPWORDS = {
    "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
    "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
    "this", "that", "these", "those", "it", "its", "as", "if", "not",
    "can", "will", "would", "could", "should", "do", "does", "did", "have",
    "has", "had", "my", "me", "we", "our", "you", "your", "what", "how",
    "why", "when", "where", "which", "who", "about", "into", "tell", "give",
    "please", "file", "files", "doc", "docs", "document", "documents",
}


def sanitize_filename(filename: str) -> str:
    name = Path(filename or "untitled.txt").name
    cleaned = re.sub(r"[^A-Za-z0-9._ -]", "_", name).strip()
    return cleaned or "untitled.txt"


def extract_text(filename: str, raw_bytes: bytes) -> str:
    ext = Path(filename).suffix.lower()

    if ext == ".pdf":
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(raw_bytes))
        pages = []
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append(f"[Page {idx}]\n{text}")
        return "\n\n".join(pages)

    if ext == ".docx":
        from docx import Document
        doc = Document(io.BytesIO(raw_bytes))
        parts = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                cells = [c.text.strip().replace("\n", " ") for c in row.cells]
                if any(cells):
                    parts.append(" | ".join(cells))
        return "\n\n".join(parts)

    # Fallback: UTF-8 text decode with replacement
    try:
        return raw_bytes.decode("utf-8")
    except UnicodeDecodeError:
        return raw_bytes.decode("latin-1", errors="replace")


def chunk_text(text: str, chunk_size: int = 1200, overlap: int = 200) -> list[str]:
    normalized = re.sub(r"\r\n?", "\n", text).strip()
    if not normalized:
        return []
    if len(normalized) <= chunk_size:
        return [normalized]

    chunks: list[str] = []
    start = 0
    length = len(normalized)
    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            # Prefer breaking at a paragraph or sentence boundary
            para_break = normalized.rfind("\n\n", start + chunk_size // 2, end)
            line_break = normalized.rfind("\n", start + chunk_size // 2, end)
            space_break = normalized.rfind(" ", start + chunk_size // 2, end)
            for brk in (para_break, line_break, space_break):
                if brk != -1:
                    end = brk
                    break
        piece = normalized[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= length:
            break
        start = max(end - overlap, start + 1)
    return chunks


def store_upload_file(filename: str, raw_bytes: bytes) -> tuple[str, Path, str]:
    doc_id = uuid.uuid4().hex[:12]
    safe_name = sanitize_filename(filename)
    target = UPLOAD_DIR / f"{doc_id}_{safe_name}"
    target.write_bytes(raw_bytes)
    return doc_id, target, safe_name


def _tokenize(text: str) -> list[str]:
    tokens = re.findall(r"[a-z0-9]{2,}", text.lower())
    return [t for t in tokens if t not in STOPWORDS]


def retrieve_relevant_chunks(
    query: str,
    doc_ids: list[str] | None = None,
    top_k: int = 5,
) -> list[dict]:
    """Retrieve the most relevant document chunks using lightweight TF-IDF scoring."""
    all_chunks = get_chunks_for_docs(doc_ids if doc_ids else None)
    if not all_chunks:
        return []

    query_tokens = _tokenize(query)
    if not query_tokens:
        return all_chunks[:top_k]

    n_docs = len(all_chunks)
    tokenized_chunks = [_tokenize(c["content"]) for c in all_chunks]
    df: Counter[str] = Counter()
    for tokens in tokenized_chunks:
        for t in set(tokens):
            df[t] += 1

    scored: list[tuple[float, dict]] = []
    for chunk, tokens in zip(all_chunks, tokenized_chunks):
        if not tokens:
            continue
        tf = Counter(tokens)
        score = 0.0
        for qt in query_tokens:
            if qt in tf:
                idf = math.log((n_docs + 1) / (df[qt] + 1)) + 1.0
                score += (1 + math.log(tf[qt])) * idf
        # Small boost for exact phrase / filename match
        lower_content = chunk["content"].lower()
        if query.lower() in lower_content:
            score += 3.0
        if any(qt in chunk["filename"].lower() for qt in query_tokens):
            score += 1.5
        scored.append((score, chunk))

    scored.sort(key=lambda item: item[0], reverse=True)
    results = [item[1] for item in scored[:top_k] if item[0] > 0]
    if not results:
        # For broad queries like "summarize my document", return opening chunks
        return all_chunks[: min(top_k, len(all_chunks))]
    return results
