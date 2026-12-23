"""Built-in tools for ChelvamRo: web search, safe calculator, datetime, and document lookup."""

from __future__ import annotations

import ast
import math
import operator
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup

from app.documents import retrieve_relevant_chunks

SAFE_OPS = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
    ast.USub: operator.neg,
    ast.UAdd: operator.pos,
}

SAFE_FUNCS = {
    "sqrt": math.sqrt,
    "abs": abs,
    "round": round,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "log": math.log,
    "log10": math.log10,
    "exp": math.exp,
    "ceil": math.ceil,
    "floor": math.floor,
    "pi": math.pi,
    "e": math.e,
}


def _eval_node(node: ast.AST):
    if isinstance(node, ast.Expression):
        return _eval_node(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in SAFE_OPS:
        left = _eval_node(node.left)
        right = _eval_node(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 1000:
            raise ValueError("Exponent too large")
        return SAFE_OPS[type(node.op)](left, right)
    if isinstance(node, ast.UnaryOp) and type(node.op) in SAFE_OPS:
        return SAFE_OPS[type(node.op)](_eval_node(node.operand))
    if isinstance(node, ast.Name) and node.id in SAFE_FUNCS and isinstance(SAFE_FUNCS[node.id], (int, float)):
        return SAFE_FUNCS[node.id]
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in SAFE_FUNCS:
        fn = SAFE_FUNCS[node.func.id]
        if callable(fn):
            args = [_eval_node(a) for a in node.args]
            return fn(*args)
    raise ValueError("Unsupported expression")


def calculate(expression: str) -> dict:
    cleaned = expression.strip().replace("^", "**").replace("×", "*").replace("÷", "/")
    try:
        tree = ast.parse(cleaned, mode="eval")
        value = _eval_node(tree)
        if isinstance(value, float) and value.is_integer():
            value = int(value)
        elif isinstance(value, float):
            value = round(value, 8)
        return {"ok": True, "expression": expression.strip(), "result": str(value)}
    except Exception as exc:
        return {"ok": False, "expression": expression.strip(), "error": str(exc)}


def get_current_datetime(tz_name: str = "UTC") -> dict:
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = timezone.utc
        tz_name = "UTC"
    now = datetime.now(tz)
    return {
        "ok": True,
        "timezone": tz_name,
        "iso": now.isoformat(),
        "formatted": now.strftime("%A, %B %d, %Y at %I:%M %p %Z"),
    }


async def web_search(query: str, max_results: int = 5) -> dict:
    """Perform a live DuckDuckGo HTML search without requiring an API key."""
    url = "https://html.duckduckgo.com/html/"
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
            "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
        )
    }
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as client:
            resp = await client.post(url, data={"q": query}, headers=headers)
            resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        results = []
        for item in soup.select(".result")[:max_results]:
            link_el = item.select_one("a.result__a")
            snippet_el = item.select_one(".result__snippet")
            if not link_el:
                continue
            title = link_el.get_text(" ", strip=True)
            href = link_el.get("href", "")
            snippet = snippet_el.get_text(" ", strip=True) if snippet_el else ""
            if title and href:
                results.append({"title": title, "url": href, "snippet": snippet})
        return {"ok": True, "query": query, "results": results}
    except Exception as exc:
        return {
            "ok": False,
            "query": query,
            "results": [],
            "error": f"Web search unavailable right now: {exc}",
        }


def search_documents(query: str, doc_ids: list[str] | None = None, top_k: int = 5) -> dict:
    chunks = retrieve_relevant_chunks(query, doc_ids=doc_ids, top_k=top_k)
    return {
        "ok": True,
        "query": query,
        "count": len(chunks),
        "excerpts": [
            {
                "document_id": c["document_id"],
                "filename": c["filename"],
                "chunk_index": c["chunk_index"],
                "content": c["content"][:900],
            }
            for c in chunks
        ],
    }
