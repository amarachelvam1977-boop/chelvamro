"""Core ChelvamRo agent orchestrator combining modes, tools, documents, and LLM generation."""

from __future__ import annotations

import re
from typing import Any

from app import db
from app.llm import LLMError, generate_reply
from app.modes import get_mode
from app.tools import calculate, get_current_datetime, search_documents, web_search

MATH_PREFIX_RE = re.compile(
    r"^(?:calc(?:ulate)?|compute|eval(?:uate)?|math)\s*[:\-]?\s*(.+)$",
    re.IGNORECASE,
)
INLINE_MATH_RE = re.compile(r"^\s*[\d\s+\-*/().^×÷]+\s*$")
TIME_QUERY_RE = re.compile(
    r"\b(?:what(?:'s| is)? the (?:current )?(?:time|date)|current time|current date|today'?s date|time now)\b",
    re.IGNORECASE,
)


def _detect_math_expression(message: str) -> str | None:
    stripped = message.strip()
    m = MATH_PREFIX_RE.match(stripped)
    if m:
        return m.group(1).strip().rstrip("?")
    if INLINE_MATH_RE.match(stripped) and any(op in stripped for op in "+-*/^×÷"):
        return stripped
    return None


def _build_title(message: str) -> str:
    clean = re.sub(r"\s+", " ", message).strip()
    if len(clean) <= 44:
        return clean or "New Conversation"
    return clean[:44].rsplit(" ", 1)[0] + "..."


def _format_tool_context(tool_results: list[dict[str, Any]]) -> str:
    blocks: list[str] = []
    for item in tool_results:
        name = item["name"]
        out = item["output"]
        if name == "document_search" and out.get("excerpts"):
            lines = ["### Uploaded Document Excerpts"]
            for ex in out["excerpts"]:
                lines.append(f"**Source: {ex['filename']} (chunk {ex['chunk_index'] + 1})**\n{ex['content']}")
            blocks.append("\n\n".join(lines))
        elif name == "web_search" and out.get("results"):
            lines = [f"### Web Search Results for: {out['query']}"]
            for idx, r in enumerate(out["results"], start=1):
                lines.append(f"{idx}. [{r['title']}]({r['url']})\n   {r.get('snippet', '')}")
            blocks.append("\n".join(lines))
        elif name == "calculator" and out.get("ok"):
            blocks.append(f"### Calculator Tool Output\n`{out['expression']}` = **{out['result']}**")
        elif name == "datetime" and out.get("ok"):
            blocks.append(f"### Current Date & Time\n{out['formatted']} ({out['iso']})")
    return "\n\n---\n\n".join(blocks)


async def run_agent(
    conversation_id: str,
    user_message: str,
    mode_id: str = "general",
    use_web_search: bool = False,
    doc_ids: list[str] | None = None,
) -> dict[str, Any]:
    mode = get_mode(mode_id)
    settings = db.get_settings()

    conv = db.get_conversation(conversation_id)
    if not conv:
        raise KeyError("Conversation not found")

    history = [
        {"role": m["role"], "content": m["content"]}
        for m in conv.get("messages", [])
    ]

    # Auto-title new conversations from the first user message
    if not history and conv["title"] in ("New Conversation", ""):
        db.update_conversation(conversation_id, title=_build_title(user_message), mode=mode.id)

    # Persist user message first
    user_msg = db.add_message(
        conversation_id=conversation_id,
        role="user",
        content=user_message,
        mode=mode.id,
        doc_ids=doc_ids or [],
    )

    tool_results: list[dict[str, Any]] = []

    # 1) Calculator tool
    math_expr = _detect_math_expression(user_message)
    if math_expr:
        calc_out = calculate(math_expr)
        tool_results.append({
            "name": "calculator",
            "label": "Calculator",
            "input": math_expr,
            "summary": f"{math_expr} = {calc_out['result']}" if calc_out.get("ok") else calc_out.get("error", "Error"),
            "output": calc_out,
        })

    # 2) Datetime tool
    if TIME_QUERY_RE.search(user_message):
        tz_name = "Asia/Colombo" if "sri lanka" in user_message.lower() or "colombo" in user_message.lower() else "UTC"
        dt_out = get_current_datetime(tz_name)
        tool_results.append({
            "name": "datetime",
            "label": "Clock",
            "input": tz_name,
            "summary": dt_out["formatted"],
            "output": dt_out,
        })

    # 3) Document search tool (whenever docs are explicitly attached or in docs mode or docs exist and query asks about them)
    should_search_docs = bool(doc_ids) or mode.id == "docs"
    if not should_search_docs:
        lower = user_message.lower()
        if any(kw in lower for kw in ("document", "pdf", "file", "uploaded", "attached", "report", "notes", "csv", "contract")):
            if db.list_documents():
                should_search_docs = True

    if should_search_docs:
        doc_out = search_documents(user_message, doc_ids=doc_ids, top_k=5)
        if doc_out["count"] > 0:
            unique_names = sorted({e["filename"] for e in doc_out["excerpts"]})
            tool_results.append({
                "name": "document_search",
                "label": "Document Search",
                "input": user_message[:80],
                "summary": f"{doc_out['count']} excerpt(s) from {', '.join(unique_names)}",
                "output": doc_out,
            })

    # 4) Web search tool (controlled by explicit toggle; UI auto-enables in Research mode)
    if use_web_search:
        web_out = await web_search(user_message, max_results=5)
        tool_results.append({
            "name": "web_search",
            "label": "Web Search",
            "input": user_message[:80],
            "summary": f"{len(web_out.get('results', []))} result(s)" if web_out.get("ok") else "Search unavailable",
            "output": web_out,
        })

    # Compose system prompt with custom instructions & tool context
    system_parts = [mode.system_prompt]
    custom_inst = (settings.get("custom_instructions") or "").strip()
    if custom_inst:
        system_parts.append(f"Additional user instructions:\n{custom_inst}")

    tool_context = _format_tool_context(tool_results)
    if tool_context:
        system_parts.append(
            "Use the following verified tool outputs to answer the user accurately. "
            "Cite URLs or document filenames when referencing them.\n\n"
            + tool_context
        )

    system_prompt = "\n\n".join(system_parts)

    try:
        reply_text, provider_used, model_used = await generate_reply(
            settings=settings,
            system_prompt=system_prompt,
            history=history,
            user_message=user_message,
            mode_id=mode.id,
            tool_results=tool_results,
        )
    except LLMError as exc:
        reply_text = (
            f"I ran into an error connecting to your configured AI provider:\n\n"
            f"> {exc}\n\n"
            f"Please check your API key, model name, or base URL in **Settings** (or switch back to **Auto / Demo Mode**)."
        )
        provider_used = "error"
        model_used = ""

    # Trim large raw output fields before saving to DB trace
    compact_tools = [
        {
            "name": t["name"],
            "label": t["label"],
            "input": t["input"],
            "summary": t["summary"],
            "results": t["output"].get("results", []) if t["name"] == "web_search" else None,
            "excerpts": (
                [{"filename": e["filename"], "chunk_index": e["chunk_index"]} for e in t["output"].get("excerpts", [])]
                if t["name"] == "document_search"
                else None
            ),
        }
        for t in tool_results
    ]

    assistant_msg = db.add_message(
        conversation_id=conversation_id,
        role="assistant",
        content=reply_text,
        mode=mode.id,
        provider=provider_used,
        model=model_used,
        tools=compact_tools,
        doc_ids=doc_ids or [],
    )

    updated_conv = db.get_conversation(conversation_id)
    return {
        "conversation": {
            "id": updated_conv["id"],
            "title": updated_conv["title"],
            "mode": updated_conv["mode"],
            "updated_at": updated_conv["updated_at"],
        },
        "user_message": user_msg,
        "assistant_message": assistant_msg,
    }
