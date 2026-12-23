"""Configuration and runtime settings management for ChelvamRo."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
UPLOAD_DIR = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "chelvamro.db"
STATIC_DIR = BASE_DIR / "static"

load_dotenv(BASE_DIR / ".env")

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_PROVIDERS = {"auto", "gemini", "openai", "ollama", "demo"}


def default_settings() -> dict[str, str]:
    return {
        "provider": os.getenv("CHELVAMRO_PROVIDER", "auto").strip().lower() or "auto",
        "gemini_api_key": os.getenv("GEMINI_API_KEY", "").strip(),
        "gemini_model": os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip() or "gemini-2.5-flash",
        "openai_api_key": os.getenv("OPENAI_API_KEY", "").strip(),
        "openai_base_url": os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1").strip().rstrip("/"),
        "openai_model": os.getenv("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini",
        "ollama_base_url": os.getenv("OLLAMA_BASE_URL", "http://localhost:11434").strip().rstrip("/"),
        "ollama_model": os.getenv("OLLAMA_MODEL", "llama3.2").strip() or "llama3.2",
        "temperature": os.getenv("CHELVAMRO_TEMPERATURE", "0.7").strip() or "0.7",
        "custom_instructions": "",
        "agent_name": "ChelvamRo",
    }


def mask_secret(value: str) -> str:
    if not value:
        return ""
    if len(value) <= 8:
        return "••••"
    return f"{value[:4]}••••{value[-4:]}"


def resolve_active_provider(settings: dict[str, str]) -> str:
    pref = (settings.get("provider") or "auto").lower()
    if pref not in ALLOWED_PROVIDERS:
        pref = "auto"

    if pref == "demo":
        return "demo"
    if pref == "gemini":
        return "gemini" if settings.get("gemini_api_key") else "demo"
    if pref == "openai":
        return "openai" if settings.get("openai_api_key") else "demo"
    if pref == "ollama":
        return "ollama"

    # auto resolution
    if settings.get("gemini_api_key"):
        return "gemini"
    if settings.get("openai_api_key"):
        return "openai"
    return "demo"


def public_settings(settings: dict[str, str]) -> dict:
    active = resolve_active_provider(settings)
    active_model = {
        "gemini": settings.get("gemini_model", "gemini-2.5-flash"),
        "openai": settings.get("openai_model", "gpt-4o-mini"),
        "ollama": settings.get("ollama_model", "llama3.2"),
        "demo": "chelvamro-local-tools",
    }.get(active, "chelvamro-local-tools")

    try:
        temp = float(settings.get("temperature", "0.7"))
    except ValueError:
        temp = 0.7

    return {
        "agent_name": settings.get("agent_name", "ChelvamRo"),
        "provider": settings.get("provider", "auto"),
        "active_provider": active,
        "active_model": active_model,
        "has_gemini_key": bool(settings.get("gemini_api_key")),
        "gemini_api_key_masked": mask_secret(settings.get("gemini_api_key", "")),
        "gemini_model": settings.get("gemini_model", "gemini-2.5-flash"),
        "has_openai_key": bool(settings.get("openai_api_key")),
        "openai_api_key_masked": mask_secret(settings.get("openai_api_key", "")),
        "openai_base_url": settings.get("openai_base_url", "https://api.openai.com/v1"),
        "openai_model": settings.get("openai_model", "gpt-4o-mini"),
        "ollama_base_url": settings.get("ollama_base_url", "http://localhost:11434"),
        "ollama_model": settings.get("ollama_model", "llama3.2"),
        "temperature": max(0.0, min(2.0, temp)),
        "custom_instructions": settings.get("custom_instructions", ""),
    }
