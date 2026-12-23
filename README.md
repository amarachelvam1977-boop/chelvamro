# ChelvamRo AI Agent

**ChelvamRo** is a multi-mode AI agent web application built with **Python (FastAPI)** and a clean **Vanilla HTML/CSS/JS** interface.

## Capabilities

- **General Assistant** — Q&A, planning, writing, and everyday problem solving
- **Coding Assistant** — architecture, debugging, code generation, and reviews
- **Business & Support** — empathetic customer replies, FAQs, and policy drafts
- **Web Research** — live web search via DuckDuckGo with cited source links
- **Document Analyst** — upload PDF, DOCX, TXT, MD, CSV, JSON, or source code files with chunked TF-IDF retrieval
- **Built-in Tools** — safe AST math calculator, date/time awareness, web search, and document lookup with collapsible tool traces
- **Configurable AI Providers** — switch anytime between **Google Gemini**, **OpenAI / OpenAI-compatible APIs** (Groq, DeepSeek, OpenRouter, Together, vLLM), **Ollama (local)**, or **Demo Mode** (works immediately with no API key)
- **Persistent Workspace** — SQLite-backed conversation history, uploaded documents, settings, dark/light theme, and Markdown export

## Quick Start

```bash
cd chelvamro
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # Optional: add GEMINI_API_KEY, OPENAI_API_KEY, or Ollama URL
python run.py
```

Open `http://127.0.0.1:8000` in your browser.

You can also configure API keys, models, temperature, and custom instructions directly inside the **Settings** modal in the web UI.

## Running Tests

```bash
python -m pytest -v
```

## Deploying to a Public HTTPS Link

This repo includes ready-to-use deployment files (`Dockerfile`, `.dockerignore`, `render.yaml`, `Procfile`, `fly.toml`).

### 1. Render (easiest Blueprint deploy)
1. Push this `chelvamro` folder to a GitHub repository.
2. In Render, click **New → Blueprint** and select your repo (`render.yaml` is detected automatically).
3. Add `GEMINI_API_KEY` or `OPENAI_API_KEY` in Environment Variables (optional — works in Demo Mode without keys).
4. Click **Apply** to get your live `https://*.onrender.com` URL.

### 2. Railway
1. Connect your GitHub repo in Railway (**New Project → Deploy from GitHub**).
2. Railway automatically detects `Dockerfile` / `Procfile`.
3. Add environment variables (`GEMINI_API_KEY`, etc.) and generate a public domain under **Settings → Networking**.

### 3. Fly.io (pre-configured for Singapore `sin` region)
```bash
fly launch --no-deploy
fly volumes create chelvamro_data --size 1 --region sin
fly secrets set GEMINI_API_KEY=your_key_here
fly deploy
```

### 4. Google Cloud Run
```bash
gcloud run deploy chelvamro \
  --source . \
  --region asia-south1 \
  --allow-unauthenticated \
  --set-env-vars CHELVAMRO_PROVIDER=auto,GEMINI_MODEL=gemini-2.5-flash
```

