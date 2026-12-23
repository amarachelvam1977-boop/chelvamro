"""Configurable multi-provider LLM backend for ChelvamRo."""

from __future__ import annotations

import asyncio
from typing import Any

import httpx

from app.config import resolve_active_provider


class LLMError(RuntimeError):
    """Raised when an external LLM provider returns an error."""


async def generate_reply(
    settings: dict[str, str],
    system_prompt: str,
    history: list[dict[str, str]],
    user_message: str,
    mode_id: str,
    tool_results: list[dict[str, Any]],
) -> tuple[str, str, str]:
    """Return (reply_text, provider_used, model_used)."""
    provider = resolve_active_provider(settings)
    try:
        temp = float(settings.get("temperature", "0.7"))
    except ValueError:
        temp = 0.7
    temp = max(0.0, min(2.0, temp))

    if provider == "gemini":
        model = settings.get("gemini_model", "gemini-2.5-flash")
        text = await _call_gemini(
            api_key=settings["gemini_api_key"],
            model=model,
            system_prompt=system_prompt,
            history=history,
            user_message=user_message,
            temperature=temp,
        )
        return text, "gemini", model

    if provider == "openai":
        model = settings.get("openai_model", "gpt-4o-mini")
        base_url = settings.get("openai_base_url", "https://api.openai.com/v1")
        text = await _call_openai_compatible(
            api_key=settings["openai_api_key"],
            base_url=base_url,
            model=model,
            system_prompt=system_prompt,
            history=history,
            user_message=user_message,
            temperature=temp,
        )
        return text, "openai", model

    if provider == "ollama":
        model = settings.get("ollama_model", "llama3.2")
        base_url = settings.get("ollama_base_url", "http://localhost:11434")
        text = await _call_ollama(
            base_url=base_url,
            model=model,
            system_prompt=system_prompt,
            history=history,
            user_message=user_message,
            temperature=temp,
        )
        return text, "ollama", model

    # Built-in Demo Mode (no API key needed)
    text = _generate_demo_reply(
        user_message=user_message,
        mode_id=mode_id,
        tool_results=tool_results,
    )
    return text, "demo", "chelvamro-local-tools"


async def _call_gemini(
    api_key: str,
    model: str,
    system_prompt: str,
    history: list[dict[str, str]],
    user_message: str,
    temperature: float,
) -> str:
    def _sync_call() -> str:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        contents: list[types.Content] = []
        for msg in history[-14:]:
            role = "user" if msg["role"] == "user" else "model"
            contents.append(types.Content(role=role, parts=[types.Part.from_text(text=msg["content"])]))
        contents.append(types.Content(role="user", parts=[types.Part.from_text(text=user_message)]))

        response = client.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system_prompt,
                temperature=temperature,
            ),
        )
        if not response or not getattr(response, "text", None):
            raise LLMError("Gemini returned an empty response.")
        return response.text.strip()

    try:
        return await asyncio.to_thread(_sync_call)
    except LLMError:
        raise
    except Exception as exc:
        raise LLMError(f"Gemini error: {exc}") from exc


async def _call_openai_compatible(
    api_key: str,
    base_url: str,
    model: str,
    system_prompt: str,
    history: list[dict[str, str]],
    user_message: str,
    temperature: float,
) -> str:
    messages = [{"role": "system", "content": system_prompt}]
    for msg in history[-14:]:
        role = "user" if msg["role"] == "user" else "assistant"
        messages.append({"role": role, "content": msg["content"]})
    messages.append({"role": "user", "content": user_message})

    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
    }
    try:
        async with httpx.AsyncClient(timeout=45.0) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code >= 400:
                detail = resp.text[:300]
                raise LLMError(f"OpenAI-compatible API error ({resp.status_code}): {detail}")
            data = resp.json()
            return data["choices"][0]["message"]["content"].strip()
    except LLMError:
        raise
    except Exception as exc:
        raise LLMError(f"OpenAI-compatible request failed: {exc}") from exc


async def _call_ollama(
    base_url: str,
    model: str,
    system_prompt: str,
    history: list[dict[str, str]],
    user_message: str,
    temperature: float,
) -> str:
    messages = [{"role": "system", "content": system_prompt}]
    for msg in history[-14:]:
        role = "user" if msg["role"] == "user" else "assistant"
        messages.append({"role": role, "content": msg["content"]})
    messages.append({"role": "user", "content": user_message})

    url = f"{base_url.rstrip('/')}/api/chat"
    payload = {
        "model": model,
        "messages": messages,
        "stream": False,
        "options": {"temperature": temperature},
    }
    try:
        async with httpx.AsyncClient(timeout=60.0) as client:
            resp = await client.post(url, json=payload)
            if resp.status_code >= 400:
                raise LLMError(f"Ollama error ({resp.status_code}): {resp.text[:300]}")
            data = resp.json()
            return data["message"]["content"].strip()
    except LLMError:
        raise
    except Exception as exc:
        raise LLMError(f"Could not reach Ollama at {base_url}: {exc}") from exc


async def test_connection(settings: dict[str, str]) -> dict[str, Any]:
    provider = resolve_active_provider(settings)
    if provider == "demo":
        return {
            "ok": True,
            "provider": "demo",
            "model": "chelvamro-local-tools",
            "message": "Running in built-in Demo Mode with local tools enabled. Add an API key or select Ollama for full LLM responses.",
        }
    try:
        reply, used_provider, used_model = await generate_reply(
            settings=settings,
            system_prompt="Reply with exactly: ChelvamRo connection OK.",
            history=[],
            user_message="Ping",
            mode_id="general",
            tool_results=[],
        )
        return {
            "ok": True,
            "provider": used_provider,
            "model": used_model,
            "message": reply[:120],
        }
    except Exception as exc:
        return {
            "ok": False,
            "provider": provider,
            "model": "",
            "message": str(exc),
        }


def _generate_demo_reply(
    user_message: str,
    mode_id: str,
    tool_results: list[dict[str, Any]],
) -> str:
    """Helpful local fallback responder that showcases ChelvamRo's real tools."""
    sections: list[str] = []
    lower = user_message.lower().strip()

    calc_tools = [t for t in tool_results if t["name"] == "calculator" and t["output"].get("ok")]
    time_tools = [t for t in tool_results if t["name"] == "datetime" and t["output"].get("ok")]
    doc_tools = [t for t in tool_results if t["name"] == "document_search" and t["output"].get("excerpts")]
    web_tools = [t for t in tool_results if t["name"] == "web_search" and t["output"].get("results")]

    if calc_tools:
        out = calc_tools[0]["output"]
        sections.append(f"**Calculation Result:** `{out['expression']}` = **`{out['result']}`**")

    if time_tools:
        out = time_tools[0]["output"]
        sections.append(f"**Current Time ({out['timezone']}):** {out['formatted']}")

    if doc_tools:
        excerpts = doc_tools[0]["output"]["excerpts"]
        lines = ["**Relevant excerpts from your uploaded documents:**"]
        for ex in excerpts:
            snippet = ex["content"].strip().replace("\n", " ")
            if len(snippet) > 280:
                snippet = snippet[:280].rsplit(" ", 1)[0] + "..."
            lines.append(f"- **{ex['filename']}** (chunk {ex['chunk_index'] + 1}): {snippet}")
        sections.append("\n".join(lines))

    if web_tools:
        results = web_tools[0]["output"]["results"]
        lines = ["**Live web search findings:**"]
        for r in results:
            snippet = r.get("snippet", "")
            lines.append(f"- [{r['title']}]({r['url']})" + (f" — {snippet}" if snippet else ""))
        sections.append("\n".join(lines))

    if not sections:
        if any(g in lower for g in ("hello", "hi", "hey", "who are you", "what can you do")):
            sections.append(
                "Hello! I'm **ChelvamRo**, your multi-mode AI agent workspace. I'm currently running in **Demo Mode** with real local tools active.\n\n"
                "You can already try:\n"
                "- **Calculations**: e.g. `calculate (1250 * 0.15) + 42`\n"
                "- **Document Analysis**: upload a PDF, DOCX, TXT, CSV, or code file with the paperclip icon and ask about it\n"
                "- **Live Web Search**: toggle **Web** in the composer or switch to **Research** mode\n"
                "- **Current Time**: ask `what time is it?`\n\n"
                "Open **Settings** (top-right provider pill) to connect **Google Gemini**, **OpenAI / compatible APIs**, or **Ollama** for full AI reasoning across all five modes."
            )
        elif mode_id == "coding":
            sections.append(
                "I'm **ChelvamRo** in **Coding Assistant** mode (Demo Mode).\n\n"
                "Here's a clean starter pattern while you connect a live LLM provider in **Settings**:\n\n"
                "```python\n"
                "import asyncio\n"
                "import functools\n\n"
                "def async_retry(retries: int = 3, base_delay: float = 0.5):\n"
                "    def decorator(fn):\n"
                "        @functools.wraps(fn)\n"
                "        async def wrapper(*args, **kwargs):\n"
                "            for attempt in range(retries):\n"
                "                try:\n"
                "                    return await fn(*args, **kwargs)\n"
                "                except Exception:\n"
                "                    if attempt == retries - 1:\n"
                "                        raise\n"
                "                    await asyncio.sleep(base_delay * (2 ** attempt))\n"
                "        return wrapper\n"
                "    return decorator\n"
                "```"
            )
        elif mode_id == "support":
            sections.append(
                "I'm **ChelvamRo** in **Business & Support** mode (Demo Mode).\n\n"
                "Here's a structured draft template you can customize:\n\n"
                "> **Subject:** Update regarding your request\n>\n"
                "> Hi [Customer Name],\n>\n"
                "> Thank you for reaching out and letting us know about this. I understand how important this is, and I'm sorry for the inconvenience.\n>\n"
                "> **What we're doing:** [Action step and owner]\n"
                "> **Expected timeline:** [Timeframe]\n>\n"
                "> Please reply directly if you have any questions—I'm here to help.\n>\n"
                "> Warm regards,\n> [Your Name]"
            )
        elif mode_id == "docs":
            sections.append(
                "I'm **ChelvamRo** in **Document Analyst** mode. No matching document chunks were found yet.\n\n"
                "Click the **paperclip icon** in the message bar (or open **Documents** in the sidebar) to upload a PDF, DOCX, TXT, MD, CSV, JSON, or code file, then ask me to summarize or extract details from it."
            )
        else:
            sections.append(
                f"I received your message: *\"{user_message[:200]}\"*\n\n"
                "I'm currently running in **Demo Mode**, so I don't have an external LLM connected yet. "
                "Try uploading a document, toggling **Web** search, running a calculation (like `calculate 24 * 7 * 52`), "
                "or connecting **Google Gemini**, **OpenAI / compatible**, or **Ollama** inside **Settings** for full AI responses."
            )

    sections.append(
        "> *Demo Mode is active.* Configure Gemini, OpenAI, or Ollama in **Settings** to unlock full multi-turn reasoning."
    )
    return "\n\n".join(sections)
