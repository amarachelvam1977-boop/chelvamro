/* ChelvamRo — Standalone GitHub Pages Demo Client (zero backend required) */

(() => {
  const MODES = [
    {
      id: "general",
      name: "General Assistant",
      short_label: "General",
      tagline: "Q&A, planning, writing, calculations, and everyday problem solving.",
      suggested_prompts: [
        "calculate (250 * 4) + 18",
        "What is the current time in Sri Lanka?",
        "Build a focused 7-day learning plan for Python FastAPI",
        "Draft a clear project kickoff email for a small team",
      ],
      default_web_search: false,
    },
    {
      id: "coding",
      name: "Coding Assistant",
      short_label: "Coding",
      tagline: "Architecture, debugging, code generation, and engineering reviews.",
      suggested_prompts: [
        "Write a Python async retry decorator with exponential backoff",
        "Design a clean REST API schema for a task management app",
        "Show how to parse and validate JSON safely in JavaScript",
        "Review a SQL query pattern for indexing and performance",
      ],
      default_web_search: false,
    },
    {
      id: "support",
      name: "Business & Support",
      short_label: "Support",
      tagline: "Warm customer replies, FAQs, policies, and business communication.",
      suggested_prompts: [
        "Write an empathetic reply to a customer experiencing a delayed delivery",
        "Draft a concise SaaS refund policy FAQ section",
        "Create a polite escalation message for a billing discrepancy",
        "Outline a 5-step onboarding checklist for new clients",
      ],
      default_web_search: false,
    },
    {
      id: "research",
      name: "Web Research",
      short_label: "Research",
      tagline: "Structured comparisons, summaries, and briefings (live web search in backend).",
      suggested_prompts: [
        "Compare FastAPI, Django, and Flask for building modern AI APIs",
        "Summarize best practices for RAG chunking and retrieval accuracy",
        "Compare Gemini, OpenAI, and Ollama for deploying ChelvamRo",
        "Give me a quick deployment checklist for a Python AI agent",
      ],
      default_web_search: true,
    },
    {
      id: "docs",
      name: "Document Analyst",
      short_label: "Docs",
      tagline: "Upload TXT, MD, CSV, JSON, or code files right in your browser to search.",
      suggested_prompts: [
        "Summarize the key takeaways from my uploaded files",
        "Extract any dates, deadlines, or numbers from my notes",
        "Find action items in the attached document",
        "Draft 5 critical review questions from my uploaded text",
      ],
      default_web_search: false,
    },
  ];

  const STORAGE_KEY = "chelvamro_pages_v1";

  const state = {
    currentMode: "general",
    conversations: [],
    activeConversationId: null,
    documents: [],
    attachedDocIds: new Set(),
    webSearchEnabled: false,
    historyFilter: "",
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (saved && Array.isArray(saved.conversations)) {
      state.conversations = saved.conversations;
      state.activeConversationId = saved.activeConversationId || null;
    }
  } catch (_) {}

  function persist() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          conversations: state.conversations,
          activeConversationId: state.activeConversationId,
        })
      );
    } catch (_) {}
  }

  const el = {
    sidebar: document.getElementById("sidebar"),
    backdrop: document.getElementById("sidebar-backdrop"),
    openSidebarBtn: document.getElementById("open-sidebar-btn"),
    closeSidebarBtn: document.getElementById("close-sidebar-btn"),
    newChatBtn: document.getElementById("new-chat-btn"),
    historySearch: document.getElementById("history-search"),
    conversationList: document.getElementById("conversation-list"),
    docCountBadge: document.getElementById("doc-count-badge"),
    openDocsBtn: document.getElementById("open-docs-btn"),
    openSettingsBtn: document.getElementById("open-settings-btn"),
    modeSwitcher: document.getElementById("mode-switcher"),
    providerPill: document.getElementById("provider-pill"),
    exportChatBtn: document.getElementById("export-chat-btn"),
    themeToggleBtn: document.getElementById("theme-toggle-btn"),
    themeIconMoon: document.getElementById("theme-icon-moon"),
    themeIconSun: document.getElementById("theme-icon-sun"),
    chatScroll: document.getElementById("chat-scroll"),
    welcomeState: document.getElementById("welcome-state"),
    welcomeTagline: document.getElementById("welcome-tagline"),
    starterGrid: document.getElementById("starter-grid"),
    messagesList: document.getElementById("messages-list"),
    attachedDocsBar: document.getElementById("attached-docs-bar"),
    composerForm: document.getElementById("composer-form"),
    messageInput: document.getElementById("message-input"),
    quickFileInput: document.getElementById("quick-file-input"),
    attachFileBtn: document.getElementById("attach-file-btn"),
    webSearchToggle: document.getElementById("web-search-toggle"),
    sendBtn: document.getElementById("send-btn"),
    docsModal: document.getElementById("docs-modal"),
    docsDropzone: document.getElementById("docs-dropzone"),
    modalFileInput: document.getElementById("modal-file-input"),
    modalDocList: document.getElementById("modal-doc-list"),
    settingsModal: document.getElementById("settings-modal"),
    clearDataBtn: document.getElementById("clear-data-btn"),
    toastContainer: document.getElementById("toast-container"),
  };

  function showToast(msg, type = "info") {
    const t = document.createElement("div");
    t.className = `toast ${type === "error" ? "error" : ""}`;
    t.textContent = msg;
    el.toastContainer.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function safeHref(url) {
    const trimmed = String(url || "").trim();
    return /^(https?:\/\/|mailto:)/i.test(trimmed) ? escapeHtml(trimmed) : "#";
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  // Safe recursive-descent arithmetic parser (no eval / no Function constructor)
  function safeCalculate(raw) {
    const s = String(raw || "").replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**").replace(/\s+/g, "");
    if (!s || !/^[\d.+\-*/()]+$/.test(s)) return null;
    let i = 0;

    function parseExpr() {
      let left = parseTerm();
      while (i < s.length && (s[i] === "+" || s[i] === "-")) {
        const op = s[i++];
        const right = parseTerm();
        left = op === "+" ? left + right : left - right;
      }
      return left;
    }

    function parseTerm() {
      let left = parsePower();
      while (i < s.length && (s[i] === "*" || s[i] === "/") && !(s[i] === "*" && s[i + 1] === "*")) {
        const op = s[i++];
        const right = parsePower();
        left = op === "*" ? left * right : left / right;
      }
      return left;
    }

    function parsePower() {
      let base = parseUnary();
      if (s[i] === "*" && s[i + 1] === "*") {
        i += 2;
        const exp = parsePower();
        if (Math.abs(exp) > 1000) throw new Error("Exponent too large");
        base = Math.pow(base, exp);
      }
      return base;
    }

    function parseUnary() {
      if (s[i] === "+") { i++; return parseUnary(); }
      if (s[i] === "-") { i++; return -parseUnary(); }
      if (s[i] === "(") {
        i++;
        const v = parseExpr();
        if (s[i] !== ")") throw new Error("Unmatched parenthesis");
        i++;
        return v;
      }
      const start = i;
      while (i < s.length && /[\d.]/.test(s[i])) i++;
      if (start === i) throw new Error("Expected number");
      const num = Number(s.slice(start, i));
      if (!Number.isFinite(num)) throw new Error("Invalid number");
      return num;
    }

    try {
      const value = parseExpr();
      if (i !== s.length || !Number.isFinite(value)) return null;
      return Number.isInteger(value) ? String(value) : String(Math.round(value * 1e8) / 1e8);
    } catch (_) {
      return null;
    }
  }

  const STOP = new Set([
    "the", "and", "for", "with", "from", "this", "that", "what", "when", "where",
    "how", "why", "are", "was", "were", "file", "files", "doc", "docs", "document",
    "documents", "attached", "uploaded", "notes", "please", "about",
  ]);

  function searchDocuments(query) {
    const pool = state.attachedDocIds.size
      ? state.documents.filter((d) => state.attachedDocIds.has(d.id))
      : state.documents;
    if (!pool.length) return [];

    const terms = (query.toLowerCase().match(/[a-z0-9]{2,}/g) || []).filter((t) => !STOP.has(t));
    const scored = [];
    for (const doc of pool) {
      doc.chunks.forEach((content, idx) => {
        const lower = content.toLowerCase();
        let score = 0;
        terms.forEach((t) => { if (lower.includes(t)) score += 1; });
        if (terms.length && lower.includes(query.toLowerCase().trim())) score += 2;
        scored.push({ filename: doc.filename, chunk_index: idx, content, score });
      });
    }
    scored.sort((a, b) => b.score - a.score);
    const hits = scored.filter((x) => x.score > 0).slice(0, 4);
    return hits.length ? hits : scored.slice(0, 2);
  }

  function buildReply(userText, modeId) {
    const lower = userText.toLowerCase().trim();
    const tools = [];
    const sections = [];

    // 1) Calculator
    const calcMatch = userText.match(/^(?:calc(?:ulate)?|compute|eval(?:uate)?|math)\s*[:\-]?\s*(.+)$/i);
    const candidateExpr = calcMatch
      ? calcMatch[1].replace(/\?$/, "").trim()
      : (/^[\d\s+\-*/().^×÷]+$/.test(userText.trim()) && /[+\-*/^×÷]/.test(userText) ? userText.trim() : null);
    if (candidateExpr) {
      const result = safeCalculate(candidateExpr);
      if (result !== null) {
        tools.push({ label: "Calculator", summary: `${candidateExpr} = ${result}` });
        sections.push(`**Calculation Result:** \`${candidateExpr}\` = **\`${result}\`**`);
      }
    }

    // 2) Clock
    if (/\b(?:current time|time now|what(?:'s| is)? the (?:current )?(?:time|date)|today'?s date)\b/i.test(lower)) {
      const isSL = /sri lanka|colombo/i.test(lower);
      const tz = isSL ? "Asia/Colombo" : "UTC";
      const formatted = new Intl.DateTimeFormat("en-US", {
        dateStyle: "full",
        timeStyle: "short",
        timeZone: tz,
      }).format(new Date());
      tools.push({ label: "Clock", summary: `${tz} · ${formatted}` });
      sections.push(`**Current Time (${tz}):** ${formatted}`);
    }

    // 3) Documents
    const asksDocs = state.attachedDocIds.size > 0 || modeId === "docs" ||
      /\b(document|file|uploaded|attached|notes|csv|report)\b/i.test(lower);
    if (asksDocs) {
      const hits = searchDocuments(userText);
      if (hits.length) {
        const unique = [...new Set(hits.map((h) => h.filename))].join(", ");
        tools.push({ label: "Document Search", summary: `${hits.length} excerpt(s) from ${unique}` });
        const lines = ["**Relevant excerpts from your uploaded documents:**"];
        hits.forEach((h) => {
          const preview = h.content.replace(/\s+/g, " ").trim();
          lines.push(`- **${h.filename}** (chunk ${h.chunk_index + 1}): ${preview.slice(0, 260)}${preview.length > 260 ? "..." : ""}`);
        });
        sections.push(lines.join("\n"));
      } else if (modeId === "docs") {
        sections.push(
          "No documents are loaded yet. Click **Attach** below (or **Documents** in the sidebar) to add a `.txt`, `.md`, `.csv`, `.json`, or code file and ask me to search or analyze it."
        );
      }
    }

    if (state.webSearchEnabled) {
      tools.push({
        label: "Web Search",
        summary: "Available with live DuckDuckGo lookup in the FastAPI backend deployment",
      });
    }

    if (!sections.length) {
      if (anyMatch(lower, ["hello", "hi", "hey", "who are you", "what can you do"])) {
        sections.push(
          "Hello! I'm **ChelvamRo**, running live on GitHub Pages in **Demo Mode**.\n\n" +
          "Working tools you can try right now:\n" +
          "- **Calculations:** `calculate (250 * 4) + 18`\n" +
          "- **Current Time:** `What is the current time in Sri Lanka?`\n" +
          "- **Local File Search:** click **Attach** to load a `.txt`, `.md`, `.csv`, `.json`, or code file\n" +
          "- **All 5 Modes:** switch between General, Coding, Support, Research, and Docs above\n\n" +
          "For full **Gemini / OpenAI / Ollama** reasoning, PDF/DOCX parsing, and live DuckDuckGo web search, deploy the FastAPI backend from [GitHub](https://github.com/amarachelvam1977-boop/chelvamro)."
        );
      } else if (modeId === "coding") {
        sections.push(
          "Here's a clean production-ready **Python** async retry decorator:\n\n" +
          "```python\nimport asyncio\nimport functools\n\ndef async_retry(retries: int = 3, base_delay: float = 0.5):\n    def decorator(fn):\n        @functools.wraps(fn)\n        async def wrapper(*args, **kwargs):\n            for attempt in range(retries):\n                try:\n                    return await fn(*args, **kwargs)\n                except Exception:\n                    if attempt == retries - 1:\n                        raise\n                    await asyncio.sleep(base_delay * (2 ** attempt))\n        return wrapper\n    return decorator\n```"
        );
      } else if (modeId === "support") {
        sections.push(
          "Here's a structured **Customer Support** draft you can tailor:\n\n" +
          "> **Subject:** Update regarding your request\n>\n" +
          "> Hi [Customer Name],\n>\n" +
          "> Thank you for reaching out. I understand how important this is, and I'm sorry for the inconvenience.\n>\n" +
          "> **What we're doing:** [Action step and owner]\n" +
          "> **Expected timeline:** [Timeframe]\n>\n" +
          "> Please reply directly if you have any questions — I'm here to help.\n>\n" +
          "> Warm regards,\n> [Your Name]"
        );
      } else if (modeId === "research") {
        sections.push(
          "### Quick Research Brief — Python AI API Frameworks\n" +
          "- **FastAPI:** Best choice for modern AI APIs (async-native, automatic OpenAPI docs, Pydantic validation).\n" +
          "- **Django:** Strongest when you need a full admin panel, ORM, and built-in auth system.\n" +
          "- **Flask:** Lightweight and flexible for small microservices or custom routing.\n\n" +
          "Deploy the FastAPI backend (`render.yaml` / `Dockerfile` on [GitHub](https://github.com/amarachelvam1977-boop/chelvamro)) for live DuckDuckGo web search and cited synthesis."
        );
      } else {
        sections.push(
          `I received your message in **${modeId}** mode: *\"${userText.slice(0, 180)}\"*\n\n` +
          "This GitHub Pages site runs in **Demo Mode** with local calculator, clock, and document search active. " +
          "Deploy the FastAPI backend from [amarachelvam1977-boop/chelvamro](https://github.com/amarachelvam1977-boop/chelvamro) to connect **Google Gemini**, **OpenAI / compatible APIs**, or **Ollama**."
        );
      }
    }

    sections.push(
      "> *GitHub Pages Demo Mode.* Full AI reasoning, PDF/DOCX uploads, and live web search run on the FastAPI backend."
    );
    return { content: sections.join("\n\n"), tools };
  }

  function anyMatch(text, terms) {
    return terms.some((t) => text.includes(t));
  }

  function renderMarkdown(raw) {
    const codeBlocks = [];
    let text = String(raw || "").replace(/\r\n/g, "\n");
    text = text.replace(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g, (_, lang, code) => {
      const idx = codeBlocks.length;
      codeBlocks.push({ lang: lang || "code", code: code.replace(/\n$/, "") });
      return `\u0000CODE_${idx}\u0000`;
    });

    text = escapeHtml(text);
    const inlineFormat = (s) =>
      s
        .replace(/`([^`]+)`/g, '<code class="inline-code">$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*\n]+)\*/g, "<em>$1</em>")
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => `<a href="${safeHref(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`);

    const out = [];
    let inUl = false, inOl = false, inQuote = false;
    const closeLists = () => {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (inOl) { out.push("</ol>"); inOl = false; }
    };
    const closeQuote = () => {
      if (inQuote) { out.push("</blockquote>"); inQuote = false; }
    };

    for (const line of text.split("\n")) {
      const trimmed = line.trim();
      const cm = trimmed.match(/^\u0000CODE_(\d+)\u0000$/);
      if (cm) {
        closeLists(); closeQuote();
        const block = codeBlocks[Number(cm[1])];
        out.push(
          `<div class="code-block-wrap"><div class="code-block-header"><span>${escapeHtml(block.lang)}</span>` +
          `<button type="button" class="copy-code-btn" data-copy-code="${cm[1]}">Copy</button></div>` +
          `<pre><code>${escapeHtml(block.code)}</code></pre></div>`
        );
        continue;
      }
      if (!trimmed) { closeLists(); closeQuote(); continue; }
      if (trimmed.startsWith("&gt;")) {
        closeLists();
        if (!inQuote) { out.push("<blockquote>"); inQuote = true; }
        out.push(`<p>${inlineFormat(trimmed.replace(/^&gt;\s?/, ""))}</p>`);
        continue;
      } else { closeQuote(); }

      const hm = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (hm) { closeLists(); out.push(`<h${hm[1].length}>${inlineFormat(hm[2])}</h${hm[1].length}>`); continue; }

      const ul = trimmed.match(/^[-*]\s+(.+)$/);
      if (ul) { if (inOl) { out.push("</ol>"); inOl = false; } if (!inUl) { out.push("<ul>"); inUl = true; } out.push(`<li>${inlineFormat(ul[1])}</li>`); continue; }

      const ol = trimmed.match(/^\d+\.\s+(.+)$/);
      if (ol) { if (inUl) { out.push("</ul>"); inUl = false; } if (!inOl) { out.push("<ol>"); inOl = true; } out.push(`<li>${inlineFormat(ol[1])}</li>`); continue; }

      closeLists();
      out.push(`<p>${inlineFormat(trimmed)}</p>`);
    }
    closeLists(); closeQuote();

    const wrapper = document.createElement("div");
    wrapper.className = "prose";
    wrapper.innerHTML = out.join("\n");
    wrapper.querySelectorAll("[data-copy-code]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(codeBlocks[Number(btn.dataset.copyCode)].code);
          btn.textContent = "Copied";
          setTimeout(() => (btn.textContent = "Copy"), 1500);
        } catch (_) {}
      });
    });
    return wrapper;
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("chelvamro-theme", theme);
    const isDark = theme === "dark";
    el.themeIconMoon.style.display = isDark ? "none" : "block";
    el.themeIconSun.style.display = isDark ? "block" : "none";
  }

  function activeConv() {
    return state.conversations.find((c) => c.id === state.activeConversationId) || null;
  }

  function renderModes() {
    el.modeSwitcher.innerHTML = "";
    MODES.forEach((mode) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `mode-tab ${mode.id === state.currentMode ? "active" : ""}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(mode.id === state.currentMode));
      btn.textContent = mode.short_label;
      btn.title = mode.tagline;
      btn.addEventListener("click", () => {
        state.currentMode = mode.id;
        if (mode.default_web_search) {
          state.webSearchEnabled = true;
          updateWebToggleUI();
        }
        renderModes();
      });
      el.modeSwitcher.appendChild(btn);
    });
    const mode = MODES.find((m) => m.id === state.currentMode);
    el.welcomeTagline.textContent = mode.tagline;
    el.starterGrid.innerHTML = "";
    mode.suggested_prompts.forEach((prompt) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "starter-card";
      card.innerHTML = `<span>${escapeHtml(prompt)}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`;
      card.addEventListener("click", () => sendMessage(prompt));
      el.starterGrid.appendChild(card);
    });
  }

  function updateWebToggleUI() {
    el.webSearchToggle.classList.toggle("active", state.webSearchEnabled);
    el.webSearchToggle.setAttribute("aria-pressed", String(state.webSearchEnabled));
  }

  function renderConversations() {
    el.conversationList.innerHTML = "";
    const filter = state.historyFilter.trim().toLowerCase();
    const list = state.conversations.filter((c) => !filter || c.title.toLowerCase().includes(filter));
    if (!list.length) {
      el.conversationList.innerHTML = `<div class="empty-history">${filter ? "No matching chats." : "Your conversations will appear here."}</div>`;
      return;
    }
    list.forEach((conv) => {
      const item = document.createElement("div");
      item.className = `conv-item ${conv.id === state.activeConversationId ? "active" : ""}`;
      item.innerHTML = `
        <span class="conv-title">${escapeHtml(conv.title)}</span>
        <span class="conv-actions">
          <button type="button" class="conv-del-btn" aria-label="Delete conversation" title="Delete">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </span>`;
      item.addEventListener("click", (e) => {
        if (e.target.closest(".conv-del-btn")) return;
        state.activeConversationId = conv.id;
        state.currentMode = conv.mode || "general";
        persist();
        renderModes();
        renderConversations();
        renderMessages();
        closeSidebarMobile();
      });
      item.querySelector(".conv-del-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        state.conversations = state.conversations.filter((c) => c.id !== conv.id);
        if (state.activeConversationId === conv.id) state.activeConversationId = null;
        persist();
        renderConversations();
        renderMessages();
        showToast("Conversation deleted");
      });
      el.conversationList.appendChild(item);
    });
  }

  function renderMessages() {
    const conv = activeConv();
    const msgs = conv ? conv.messages : [];
    el.welcomeState.style.display = msgs.length ? "none" : "flex";
    el.messagesList.innerHTML = "";
    msgs.forEach((msg) => {
      const row = document.createElement("article");
      row.className = `message-row ${msg.role}`;
      if (msg.role === "user") {
        const body = document.createElement("div");
        body.className = "msg-body";
        body.textContent = msg.content;
        row.appendChild(body);
      } else {
        const avatar = document.createElement("img");
        avatar.src = "./assets/chelvamro-avatar.jpg";
        avatar.alt = "ChelvamRo";
        avatar.className = "msg-avatar";
        const body = document.createElement("div");
        body.className = "msg-body";
        const modeObj = MODES.find((m) => m.id === msg.mode);
        const meta = document.createElement("div");
        meta.className = "msg-meta";
        meta.innerHTML = `<span class="msg-author">ChelvamRo</span>` +
          (modeObj ? `<span class="msg-mode-tag">${escapeHtml(modeObj.short_label)}</span>` : "") +
          `<span>demo</span>`;
        body.appendChild(meta);

        if (Array.isArray(msg.tools) && msg.tools.length) {
          const details = document.createElement("details");
          details.className = "tool-trace";
          details.innerHTML =
            `<summary><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>Used ${msg.tools.length} tool${msg.tools.length > 1 ? "s" : ""}</summary>` +
            `<div class="tool-trace-body">${msg.tools.map((t) => `<div class="tool-item"><span class="tool-name">${escapeHtml(t.label)}:</span> <span>${escapeHtml(t.summary)}</span></div>`).join("")}</div>`;
          body.appendChild(details);
        }

        body.appendChild(renderMarkdown(msg.content));
        const actions = document.createElement("div");
        actions.className = "msg-actions";
        const copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "msg-action-btn";
        copyBtn.textContent = "Copy";
        copyBtn.addEventListener("click", async () => {
          try {
            await navigator.clipboard.writeText(msg.content);
            copyBtn.textContent = "Copied";
            setTimeout(() => (copyBtn.textContent = "Copy"), 1500);
          } catch (_) {}
        });
        actions.appendChild(copyBtn);
        body.appendChild(actions);
        row.append(avatar, body);
      }
      el.messagesList.appendChild(row);
    });
    el.chatScroll.scrollTop = el.chatScroll.scrollHeight;
  }

  function renderDocs() {
    el.docCountBadge.textContent = String(state.documents.length);
    const attached = state.documents.filter((d) => state.attachedDocIds.has(d.id));
    el.attachedDocsBar.hidden = !attached.length;
    el.attachedDocsBar.innerHTML = "";
    attached.forEach((doc) => {
      const chip = document.createElement("span");
      chip.className = "attached-chip";
      chip.innerHTML = `<span>${escapeHtml(doc.filename)}</span><button type="button" aria-label="Detach">×</button>`;
      chip.querySelector("button").addEventListener("click", () => {
        state.attachedDocIds.delete(doc.id);
        renderDocs();
      });
      el.attachedDocsBar.appendChild(chip);
    });

    el.modalDocList.innerHTML = "";
    if (!state.documents.length) {
      el.modalDocList.innerHTML = `<p class="modal-subtitle">No documents uploaded yet.</p>`;
      return;
    }
    state.documents.forEach((doc) => {
      const isAttached = state.attachedDocIds.has(doc.id);
      const card = document.createElement("div");
      card.className = "doc-card";
      card.innerHTML = `
        <div class="doc-info">
          <div class="doc-name">${escapeHtml(doc.filename)}</div>
          <div class="doc-meta">${formatBytes(doc.size_bytes)} · ${doc.chunks.length} chunk${doc.chunks.length === 1 ? "" : "s"}</div>
          <div class="doc-preview">${escapeHtml(doc.preview)}</div>
        </div>
        <div class="doc-actions">
          <button type="button" class="btn-secondary doc-toggle-btn">${isAttached ? "Attached" : "Attach"}</button>
          <button type="button" class="icon-btn doc-del-btn" aria-label="Delete document" title="Delete">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>`;
      card.querySelector(".doc-toggle-btn").addEventListener("click", () => {
        if (state.attachedDocIds.has(doc.id)) state.attachedDocIds.delete(doc.id);
        else state.attachedDocIds.add(doc.id);
        renderDocs();
      });
      card.querySelector(".doc-del-btn").addEventListener("click", () => {
        state.documents = state.documents.filter((d) => d.id !== doc.id);
        state.attachedDocIds.delete(doc.id);
        renderDocs();
        showToast("Document removed");
      });
      el.modalDocList.appendChild(card);
    });
  }

  function handleFiles(fileList) {
    Array.from(fileList || []).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = String(reader.result || "").trim();
        if (!text) {
          showToast(`${file.name} appears empty`, "error");
          return;
        }
        const chunks = [];
        for (let i = 0; i < text.length; i += 1000) chunks.push(text.slice(i, i + 1000));
        const id = "doc_" + Math.random().toString(36).slice(2, 10);
        state.documents.unshift({
          id,
          filename: file.name,
          size_bytes: file.size,
          chunks,
          preview: text.replace(/\s+/g, " ").slice(0, 180) + (text.length > 180 ? "..." : ""),
        });
        state.attachedDocIds.add(id);
        renderDocs();
        showToast(`Loaded ${file.name}`);
      };
      reader.readAsText(file);
    });
  }

  function autoResize() {
    el.messageInput.style.height = "auto";
    el.messageInput.style.height = `${Math.min(el.messageInput.scrollHeight, 180)}px`;
  }

  function sendMessage(forcedText) {
    const text = (forcedText !== undefined ? forcedText : el.messageInput.value).trim();
    if (!text) return;
    el.messageInput.value = "";
    autoResize();
    el.sendBtn.disabled = true;

    let conv = activeConv();
    if (!conv) {
      conv = {
        id: "c_" + Date.now().toString(36),
        title: text.length > 42 ? text.slice(0, 42) + "..." : text,
        mode: state.currentMode,
        messages: [],
      };
      state.conversations.unshift(conv);
      state.activeConversationId = conv.id;
    }
    conv.mode = state.currentMode;
    conv.messages.push({ role: "user", content: text, mode: state.currentMode });
    const reply = buildReply(text, state.currentMode);
    conv.messages.push({ role: "assistant", content: reply.content, mode: state.currentMode, tools: reply.tools });
    persist();
    renderConversations();
    renderMessages();
  }

  function openModal(modal) { modal.hidden = false; }
  function closeModal(modal) { modal.hidden = true; }
  function openSidebarMobile() { el.sidebar.classList.add("open"); el.backdrop.classList.add("open"); }
  function closeSidebarMobile() { el.sidebar.classList.remove("open"); el.backdrop.classList.remove("open"); }

  function bindEvents() {
    el.openSidebarBtn.addEventListener("click", openSidebarMobile);
    el.closeSidebarBtn.addEventListener("click", closeSidebarMobile);
    el.backdrop.addEventListener("click", closeSidebarMobile);
    el.newChatBtn.addEventListener("click", () => {
      state.activeConversationId = null;
      persist();
      renderConversations();
      renderMessages();
      closeSidebarMobile();
      el.messageInput.focus();
    });
    el.historySearch.addEventListener("input", () => {
      state.historyFilter = el.historySearch.value;
      renderConversations();
    });
    el.themeToggleBtn.addEventListener("click", () => {
      const cur = document.documentElement.getAttribute("data-theme") || "light";
      applyTheme(cur === "dark" ? "light" : "dark");
    });
    el.exportChatBtn.addEventListener("click", () => {
      const conv = activeConv();
      if (!conv || !conv.messages.length) { showToast("Nothing to export yet"); return; }
      const lines = [`# ${conv.title}\n`];
      conv.messages.forEach((m) => lines.push(`### ${m.role === "user" ? "You" : "ChelvamRo"}\n\n${m.content}\n`));
      const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "chelvamro-chat.md";
      a.click();
      URL.revokeObjectURL(a.href);
    });
    el.openDocsBtn.addEventListener("click", () => { renderDocs(); openModal(el.docsModal); });
    el.openSettingsBtn.addEventListener("click", () => openModal(el.settingsModal));
    el.providerPill.addEventListener("click", () => openModal(el.settingsModal));
    el.clearDataBtn.addEventListener("click", () => {
      state.conversations = [];
      state.activeConversationId = null;
      localStorage.removeItem(STORAGE_KEY);
      renderConversations();
      renderMessages();
      showToast("Local demo history cleared");
    });
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(document.getElementById(btn.getAttribute("data-close-modal"))));
    });
    [el.docsModal, el.settingsModal].forEach((overlay) => {
      overlay.addEventListener("click", (e) => { if (e.target === overlay) closeModal(overlay); });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { closeModal(el.docsModal); closeModal(el.settingsModal); closeSidebarMobile(); }
    });
    el.messageInput.addEventListener("input", () => {
      autoResize();
      el.sendBtn.disabled = !el.messageInput.value.trim();
    });
    el.messageInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
    });
    el.composerForm.addEventListener("submit", (e) => { e.preventDefault(); sendMessage(); });
    el.webSearchToggle.addEventListener("click", () => {
      state.webSearchEnabled = !state.webSearchEnabled;
      updateWebToggleUI();
    });
    el.attachFileBtn.addEventListener("click", () => el.quickFileInput.click());
    el.quickFileInput.addEventListener("change", () => { handleFiles(el.quickFileInput.files); el.quickFileInput.value = ""; });
    el.docsDropzone.addEventListener("click", () => el.modalFileInput.click());
    el.modalFileInput.addEventListener("change", () => { handleFiles(el.modalFileInput.files); el.modalFileInput.value = ""; });
    el.docsDropzone.addEventListener("dragover", (e) => { e.preventDefault(); el.docsDropzone.classList.add("dragover"); });
    el.docsDropzone.addEventListener("dragleave", () => el.docsDropzone.classList.remove("dragover"));
    el.docsDropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      el.docsDropzone.classList.remove("dragover");
      handleFiles(e.dataTransfer.files);
    });
  }

  applyTheme(localStorage.getItem("chelvamro-theme") || "light");
  bindEvents();
  renderModes();
  updateWebToggleUI();
  renderConversations();
  renderMessages();
  renderDocs();
})();
