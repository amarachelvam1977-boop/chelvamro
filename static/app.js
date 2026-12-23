/* ChelvamRo Interactive Web Client */

(() => {
  const state = {
    modes: [],
    currentMode: "general",
    conversations: [],
    activeConversationId: null,
    activeMessages: [],
    documents: [],
    attachedDocIds: new Set(),
    webSearchEnabled: false,
    settings: null,
    isSending: false,
    historyFilter: "",
  };

  // ---------- DOM Cache ----------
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
    providerDot: document.getElementById("provider-status-dot"),
    providerPillText: document.getElementById("provider-pill-text"),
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
    settingsForm: document.getElementById("settings-form"),
    settingProvider: document.getElementById("setting-provider"),
    settingGeminiKey: document.getElementById("setting-gemini-key"),
    settingGeminiModel: document.getElementById("setting-gemini-model"),
    geminiKeyStatus: document.getElementById("gemini-key-status"),
    clearGeminiKey: document.getElementById("clear-gemini-key"),
    settingOpenaiKey: document.getElementById("setting-openai-key"),
    settingOpenaiModel: document.getElementById("setting-openai-model"),
    settingOpenaiBase: document.getElementById("setting-openai-base"),
    openaiKeyStatus: document.getElementById("openai-key-status"),
    clearOpenaiKey: document.getElementById("clear-openai-key"),
    settingOllamaBase: document.getElementById("setting-ollama-base"),
    settingOllamaModel: document.getElementById("setting-ollama-model"),
    settingTemp: document.getElementById("setting-temp"),
    tempValue: document.getElementById("temp-value"),
    settingCustomInstructions: document.getElementById("setting-custom-instructions"),
    testConnectionBtn: document.getElementById("test-connection-btn"),
    connectionTestResult: document.getElementById("connection-test-result"),
    toastContainer: document.getElementById("toast-container"),
  };

  // ---------- Helpers ----------

  async function api(path, options = {}) {
    const resp = await fetch(path, options);
    if (!resp.ok) {
      let detail = `Request failed (${resp.status})`;
      try {
        const data = await resp.json();
        if (data.detail) detail = data.detail;
      } catch (_) {}
      throw new Error(detail);
    }
    return resp.json();
  }

  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type === "error" ? "error" : ""}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);
    setTimeout(() => toast.remove(), 3400);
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
    if (/^(https?:\/\/|mailto:)/i.test(trimmed)) return escapeHtml(trimmed);
    return "#";
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  // Safe, dependency-free Markdown renderer
  function renderMarkdown(raw) {
    const codeBlocks = [];
    let text = String(raw || "").replace(/\r\n/g, "\n");

    // Extract fenced code blocks before escaping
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
        .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, url) => {
          return `<a href="${safeHref(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`;
        });

    const lines = text.split("\n");
    const out = [];
    let inUl = false;
    let inOl = false;
    let inQuote = false;

    const closeLists = () => {
      if (inUl) { out.push("</ul>"); inUl = false; }
      if (inOl) { out.push("</ol>"); inOl = false; }
    };
    const closeQuote = () => {
      if (inQuote) { out.push("</blockquote>"); inQuote = false; }
    };

    for (const line of lines) {
      const trimmed = line.trim();
      const codeMatch = trimmed.match(/^\u0000CODE_(\d+)\u0000$/);
      if (codeMatch) {
        closeLists();
        closeQuote();
        const block = codeBlocks[Number(codeMatch[1])];
        out.push(
          `<div class="code-block-wrap">` +
            `<div class="code-block-header"><span>${escapeHtml(block.lang)}</span>` +
            `<button type="button" class="copy-code-btn" data-copy-code="${codeMatch[1]}">Copy</button></div>` +
            `<pre><code>${escapeHtml(block.code)}</code></pre>` +
          `</div>`
        );
        continue;
      }

      if (!trimmed) {
        closeLists();
        closeQuote();
        continue;
      }

      if (trimmed.startsWith("&gt;")) {
        closeLists();
        if (!inQuote) { out.push("<blockquote>"); inQuote = true; }
        const qContent = trimmed.replace(/^&gt;\s?/, "");
        out.push(`<p>${inlineFormat(qContent)}</p>`);
        continue;
      } else {
        closeQuote();
      }

      const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        closeLists();
        const lvl = hMatch[1].length;
        out.push(`<h${lvl}>${inlineFormat(hMatch[2])}</h${lvl}>`);
        continue;
      }

      const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (inOl) { out.push("</ol>"); inOl = false; }
        if (!inUl) { out.push("<ul>"); inUl = true; }
        out.push(`<li>${inlineFormat(ulMatch[1])}</li>`);
        continue;
      }

      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (inUl) { out.push("</ul>"); inUl = false; }
        if (!inOl) { out.push("<ol>"); inOl = true; }
        out.push(`<li>${inlineFormat(olMatch[1])}</li>`);
        continue;
      }

      closeLists();
      out.push(`<p>${inlineFormat(trimmed)}</p>`);
    }

    closeLists();
    closeQuote();

    const wrapper = document.createElement("div");
    wrapper.className = "prose";
    wrapper.innerHTML = out.join("\n");

    wrapper.querySelectorAll("[data-copy-code]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const idx = Number(btn.getAttribute("data-copy-code"));
        try {
          await navigator.clipboard.writeText(codeBlocks[idx].code);
          btn.textContent = "Copied";
          setTimeout(() => (btn.textContent = "Copy"), 1600);
        } catch (_) {
          showToast("Could not copy code", "error");
        }
      });
    });

    return wrapper;
  }

  // ---------- Theme ----------

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("chelvamro-theme", theme);
    const isDark = theme === "dark";
    el.themeIconMoon.style.display = isDark ? "none" : "block";
    el.themeIconSun.style.display = isDark ? "block" : "none";
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  }

  // ---------- Rendering ----------

  function renderModes() {
    el.modeSwitcher.innerHTML = "";
    for (const mode of state.modes) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `mode-tab ${mode.id === state.currentMode ? "active" : ""}`;
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", String(mode.id === state.currentMode));
      btn.textContent = mode.short_label;
      btn.title = mode.tagline;
      btn.addEventListener("click", () => selectMode(mode.id));
      el.modeSwitcher.appendChild(btn);
    }
    renderWelcomeStarters();
  }

  function selectMode(modeId) {
    state.currentMode = modeId;
    const mode = state.modes.find((m) => m.id === modeId);
    if (mode && mode.default_web_search) {
      state.webSearchEnabled = true;
      updateWebToggleUI();
    }
    renderModes();
  }

  function updateWebToggleUI() {
    el.webSearchToggle.classList.toggle("active", state.webSearchEnabled);
    el.webSearchToggle.setAttribute("aria-pressed", String(state.webSearchEnabled));
  }

  function renderWelcomeStarters() {
    const mode = state.modes.find((m) => m.id === state.currentMode);
    if (!mode) return;
    el.welcomeTagline.textContent = mode.tagline;
    el.starterGrid.innerHTML = "";
    for (const prompt of mode.suggested_prompts) {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "starter-card";
      card.innerHTML = `<span>${escapeHtml(prompt)}</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`;
      card.addEventListener("click", () => {
        el.messageInput.value = prompt;
        autoResizeTextarea();
        updateSendState();
        sendMessage();
      });
      el.starterGrid.appendChild(card);
    }
  }

  function renderProviderPill() {
    if (!state.settings) return;
    const active = state.settings.active_provider;
    const labels = {
      gemini: "Gemini",
      openai: "OpenAI API",
      ollama: "Ollama",
      demo: "Demo Mode",
    };
    el.providerPillText.textContent = labels[active] || "Demo Mode";
    el.providerDot.classList.toggle("live", active !== "demo");
  }

  function renderConversations() {
    el.conversationList.innerHTML = "";
    const filter = state.historyFilter.trim().toLowerCase();
    const list = state.conversations.filter((c) =>
      !filter || c.title.toLowerCase().includes(filter)
    );

    if (!list.length) {
      const empty = document.createElement("div");
      empty.className = "empty-history";
      empty.textContent = filter ? "No matching chats." : "Your conversations will appear here.";
      el.conversationList.appendChild(empty);
      return;
    }

    for (const conv of list) {
      const item = document.createElement("div");
      item.className = `conv-item ${conv.id === state.activeConversationId ? "active" : ""}`;
      item.innerHTML = `
        <span class="conv-title">${escapeHtml(conv.title)}</span>
        <span class="conv-actions">
          <button type="button" class="conv-del-btn" aria-label="Delete conversation" title="Delete">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </span>
      `;
      item.addEventListener("click", (e) => {
        if (e.target.closest(".conv-del-btn")) return;
        openConversation(conv.id);
        closeSidebarMobile();
      });
      item.querySelector(".conv-del-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        deleteConversation(conv.id);
      });
      el.conversationList.appendChild(item);
    }
  }

  function renderMessages() {
    const hasMessages = state.activeMessages.length > 0 || state.isSending;
    el.welcomeState.style.display = hasMessages ? "none" : "flex";
    el.messagesList.innerHTML = "";

    for (const msg of state.activeMessages) {
      const row = document.createElement("article");
      row.className = `message-row ${msg.role}`;

      if (msg.role === "user") {
        const body = document.createElement("div");
        body.className = "msg-body";
        body.textContent = msg.content;
        row.appendChild(body);
      } else {
        const avatar = document.createElement("img");
        avatar.src = "/static/assets/chelvamro-avatar.jpg";
        avatar.alt = "ChelvamRo";
        avatar.className = "msg-avatar";
        row.appendChild(avatar);

        const body = document.createElement("div");
        body.className = "msg-body";

        const meta = document.createElement("div");
        meta.className = "msg-meta";
        const modeObj = state.modes.find((m) => m.id === msg.mode);
        meta.innerHTML = `<span class="msg-author">ChelvamRo</span>` +
          (modeObj ? `<span class="msg-mode-tag">${escapeHtml(modeObj.short_label)}</span>` : "") +
          (msg.provider && msg.provider !== "error" ? `<span>${escapeHtml(msg.provider)}</span>` : "");
        body.appendChild(meta);

        if (Array.isArray(msg.tools) && msg.tools.length > 0) {
          const details = document.createElement("details");
          details.className = "tool-trace";
          const summary = document.createElement("summary");
          summary.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/></svg>Used ${msg.tools.length} tool${msg.tools.length > 1 ? "s" : ""}`;
          details.appendChild(summary);

          const traceBody = document.createElement("div");
          traceBody.className = "tool-trace-body";
          for (const t of msg.tools) {
            const tRow = document.createElement("div");
            tRow.className = "tool-item";
            tRow.innerHTML = `<span class="tool-name">${escapeHtml(t.label || t.name)}:</span> <span>${escapeHtml(t.summary || t.input || "")}</span>`;
            traceBody.appendChild(tRow);
          }
          details.appendChild(traceBody);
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

        row.appendChild(body);
      }

      el.messagesList.appendChild(row);
    }

    if (state.isSending) {
      const thinking = document.createElement("div");
      thinking.className = "message-row assistant";
      thinking.innerHTML = `
        <img src="/static/assets/chelvamro-avatar.jpg" alt="ChelvamRo" class="msg-avatar" />
        <div class="msg-body">
          <div class="msg-meta"><span class="msg-author">ChelvamRo</span><span>Thinking…</span></div>
          <div class="thinking-dots"><span></span><span></span><span></span></div>
        </div>
      `;
      el.messagesList.appendChild(thinking);
    }

    el.chatScroll.scrollTop = el.chatScroll.scrollHeight;
  }

  function renderAttachedDocsBar() {
    const attached = state.documents.filter((d) => state.attachedDocIds.has(d.id));
    if (!attached.length) {
      el.attachedDocsBar.hidden = true;
      el.attachedDocsBar.innerHTML = "";
      return;
    }
    el.attachedDocsBar.hidden = false;
    el.attachedDocsBar.innerHTML = "";
    for (const doc of attached) {
      const chip = document.createElement("span");
      chip.className = "attached-chip";
      chip.innerHTML = `<span>${escapeHtml(doc.filename)}</span><button type="button" aria-label="Detach ${escapeHtml(doc.filename)}">×</button>`;
      chip.querySelector("button").addEventListener("click", () => {
        state.attachedDocIds.delete(doc.id);
        renderAttachedDocsBar();
        renderDocsModalList();
      });
      el.attachedDocsBar.appendChild(chip);
    }
  }

  function renderDocsModalList() {
    el.docCountBadge.textContent = String(state.documents.length);
    el.modalDocList.innerHTML = "";
    if (!state.documents.length) {
      const empty = document.createElement("p");
      empty.className = "modal-subtitle";
      empty.textContent = "No documents uploaded yet.";
      el.modalDocList.appendChild(empty);
      return;
    }

    for (const doc of state.documents) {
      const isAttached = state.attachedDocIds.has(doc.id);
      const card = document.createElement("div");
      card.className = "doc-card";
      card.innerHTML = `
        <div class="doc-info">
          <div class="doc-name">${escapeHtml(doc.filename)}</div>
          <div class="doc-meta">${formatBytes(doc.size_bytes)} · ${doc.chunk_count} chunk${doc.chunk_count === 1 ? "" : "s"}</div>
          <div class="doc-preview">${escapeHtml(doc.summary_preview || "")}</div>
        </div>
        <div class="doc-actions">
          <button type="button" class="btn-secondary doc-toggle-btn">${isAttached ? "Attached" : "Attach"}</button>
          <button type="button" class="icon-btn doc-del-btn" aria-label="Delete document" title="Delete">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>
          </button>
        </div>
      `;
      card.querySelector(".doc-toggle-btn").addEventListener("click", () => {
        if (state.attachedDocIds.has(doc.id)) state.attachedDocIds.delete(doc.id);
        else state.attachedDocIds.add(doc.id);
        renderAttachedDocsBar();
        renderDocsModalList();
      });
      card.querySelector(".doc-del-btn").addEventListener("click", () => deleteDocument(doc.id));
      el.modalDocList.appendChild(card);
    }
  }

  // ---------- Actions ----------

  async function refreshConversations() {
    const data = await api("/api/conversations");
    state.conversations = data.conversations || [];
    renderConversations();
  }

  async function refreshDocuments() {
    const data = await api("/api/documents");
    state.documents = data.documents || [];
    const validIds = new Set(state.documents.map((d) => d.id));
    for (const id of Array.from(state.attachedDocIds)) {
      if (!validIds.has(id)) state.attachedDocIds.delete(id);
    }
    renderAttachedDocsBar();
    renderDocsModalList();
  }

  async function openConversation(id) {
    try {
      const conv = await api(`/api/conversations/${id}`);
      state.activeConversationId = conv.id;
      state.activeMessages = conv.messages || [];
      if (conv.mode) state.currentMode = conv.mode;
      renderModes();
      renderConversations();
      renderMessages();
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function startNewChat() {
    state.activeConversationId = null;
    state.activeMessages = [];
    renderConversations();
    renderMessages();
    el.messageInput.focus();
    closeSidebarMobile();
  }

  async function deleteConversation(id) {
    try {
      await api(`/api/conversations/${id}`, { method: "DELETE" });
      if (state.activeConversationId === id) {
        startNewChat();
      }
      await refreshConversations();
      showToast("Conversation deleted");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function uploadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    for (const file of files) {
      const formData = new FormData();
      formData.append("file", file);
      try {
        const doc = await api("/api/documents", { method: "POST", body: formData });
        state.attachedDocIds.add(doc.id);
        showToast(`Uploaded ${doc.filename}`);
      } catch (err) {
        showToast(`${file.name}: ${err.message}`, "error");
      }
    }
    await refreshDocuments();
  }

  async function deleteDocument(docId) {
    try {
      await api(`/api/documents/${docId}`, { method: "DELETE" });
      state.attachedDocIds.delete(docId);
      await refreshDocuments();
      showToast("Document removed");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function autoResizeTextarea() {
    el.messageInput.style.height = "auto";
    el.messageInput.style.height = `${Math.min(el.messageInput.scrollHeight, 180)}px`;
  }

  function updateSendState() {
    const hasText = el.messageInput.value.trim().length > 0;
    el.sendBtn.disabled = !hasText || state.isSending;
  }

  async function sendMessage() {
    const text = el.messageInput.value.trim();
    if (!text || state.isSending) return;

    state.isSending = true;
    el.messageInput.value = "";
    autoResizeTextarea();
    updateSendState();

    // Optimistic user message
    state.activeMessages.push({
      id: `tmp-${Date.now()}`,
      role: "user",
      content: text,
      mode: state.currentMode,
    });
    renderMessages();

    try {
      const payload = {
        conversation_id: state.activeConversationId,
        message: text,
        mode: state.currentMode,
        use_web_search: state.webSearchEnabled,
        doc_ids: Array.from(state.attachedDocIds),
      };
      const res = await api("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      state.activeConversationId = res.conversation.id;
      // Replace optimistic user message with persisted pair
      state.activeMessages.pop();
      state.activeMessages.push(res.user_message, res.assistant_message);
      await refreshConversations();
    } catch (err) {
      state.activeMessages.push({
        id: `err-${Date.now()}`,
        role: "assistant",
        content: `Sorry, something went wrong: **${err.message}**`,
        mode: state.currentMode,
        provider: "error",
      });
      showToast(err.message, "error");
    } finally {
      state.isSending = false;
      updateSendState();
      renderMessages();
      el.messageInput.focus();
    }
  }

  function exportCurrentChat() {
    if (!state.activeMessages.length) {
      showToast("Nothing to export yet");
      return;
    }
    const conv = state.conversations.find((c) => c.id === state.activeConversationId);
    const title = conv ? conv.title : "ChelvamRo Conversation";
    const lines = [`# ${title}\n`];
    for (const m of state.activeMessages) {
      const heading = m.role === "user" ? "### You" : "### ChelvamRo";
      lines.push(`${heading}\n\n${m.content}\n`);
    }
    const blob = new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "chelvamro-chat"}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ---------- Settings ----------

  function populateSettingsForm() {
    const s = state.settings;
    if (!s) return;
    el.settingProvider.value = s.provider || "auto";
    el.settingGeminiKey.value = "";
    el.settingGeminiModel.value = s.gemini_model || "gemini-2.5-flash";
    el.geminiKeyStatus.textContent = s.has_gemini_key ? `(Saved: ${s.gemini_api_key_masked})` : "(Not set)";
    el.clearGeminiKey.checked = false;

    el.settingOpenaiKey.value = "";
    el.settingOpenaiModel.value = s.openai_model || "gpt-4o-mini";
    el.settingOpenaiBase.value = s.openai_base_url || "https://api.openai.com/v1";
    el.openaiKeyStatus.textContent = s.has_openai_key ? `(Saved: ${s.openai_api_key_masked})` : "(Not set)";
    el.clearOpenaiKey.checked = false;

    el.settingOllamaBase.value = s.ollama_base_url || "http://localhost:11434";
    el.settingOllamaModel.value = s.ollama_model || "llama3.2";

    el.settingTemp.value = String(s.temperature ?? 0.7);
    el.tempValue.textContent = Number(s.temperature ?? 0.7).toFixed(1);
    el.settingCustomInstructions.value = s.custom_instructions || "";
    el.connectionTestResult.hidden = true;
  }

  async function saveSettings(e) {
    e.preventDefault();
    const payload = {
      provider: el.settingProvider.value,
      gemini_model: el.settingGeminiModel.value.trim(),
      openai_model: el.settingOpenaiModel.value.trim(),
      openai_base_url: el.settingOpenaiBase.value.trim(),
      ollama_base_url: el.settingOllamaBase.value.trim(),
      ollama_model: el.settingOllamaModel.value.trim(),
      temperature: Number(el.settingTemp.value),
      custom_instructions: el.settingCustomInstructions.value,
      clear_gemini_key: el.clearGeminiKey.checked,
      clear_openai_key: el.clearOpenaiKey.checked,
    };
    if (el.settingGeminiKey.value.trim()) payload.gemini_api_key = el.settingGeminiKey.value.trim();
    if (el.settingOpenaiKey.value.trim()) payload.openai_api_key = el.settingOpenaiKey.value.trim();

    try {
      state.settings = await api("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      renderProviderPill();
      populateSettingsForm();
      closeModal(el.settingsModal);
      showToast("Settings saved");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function runConnectionTest() {
    el.connectionTestResult.hidden = false;
    el.connectionTestResult.className = "connection-result";
    el.connectionTestResult.textContent = "Testing connection...";
    try {
      const res = await api("/api/settings/test", { method: "POST" });
      el.connectionTestResult.className = `connection-result ${res.ok ? "ok" : "err"}`;
      el.connectionTestResult.textContent = res.ok
        ? `Connected (${res.provider}${res.model ? ` · ${res.model}` : ""}): ${res.message}`
        : `Failed (${res.provider}): ${res.message}`;
    } catch (err) {
      el.connectionTestResult.className = "connection-result err";
      el.connectionTestResult.textContent = err.message;
    }
  }

  // ---------- Modals & Sidebar ----------

  function openModal(modal) {
    modal.hidden = false;
  }

  function closeModal(modal) {
    modal.hidden = true;
  }

  function openSidebarMobile() {
    el.sidebar.classList.add("open");
    el.backdrop.classList.add("open");
  }

  function closeSidebarMobile() {
    el.sidebar.classList.remove("open");
    el.backdrop.classList.remove("open");
  }

  // ---------- Event Binding ----------

  function bindEvents() {
    el.openSidebarBtn.addEventListener("click", openSidebarMobile);
    el.closeSidebarBtn.addEventListener("click", closeSidebarMobile);
    el.backdrop.addEventListener("click", closeSidebarMobile);

    el.newChatBtn.addEventListener("click", startNewChat);
    el.historySearch.addEventListener("input", () => {
      state.historyFilter = el.historySearch.value;
      renderConversations();
    });

    el.themeToggleBtn.addEventListener("click", toggleTheme);
    el.exportChatBtn.addEventListener("click", exportCurrentChat);

    el.openDocsBtn.addEventListener("click", () => {
      renderDocsModalList();
      openModal(el.docsModal);
    });
    el.openSettingsBtn.addEventListener("click", () => {
      populateSettingsForm();
      openModal(el.settingsModal);
    });
    el.providerPill.addEventListener("click", () => {
      populateSettingsForm();
      openModal(el.settingsModal);
    });

    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.getAttribute("data-close-modal"));
        if (target) closeModal(target);
      });
    });

    [el.docsModal, el.settingsModal].forEach((overlay) => {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) closeModal(overlay);
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal(el.docsModal);
        closeModal(el.settingsModal);
        closeSidebarMobile();
      }
    });

    el.messageInput.addEventListener("input", () => {
      autoResizeTextarea();
      updateSendState();
    });

    el.messageInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });

    el.composerForm.addEventListener("submit", (e) => {
      e.preventDefault();
      sendMessage();
    });

    el.webSearchToggle.addEventListener("click", () => {
      state.webSearchEnabled = !state.webSearchEnabled;
      updateWebToggleUI();
    });

    el.attachFileBtn.addEventListener("click", () => el.quickFileInput.click());
    el.quickFileInput.addEventListener("change", () => {
      uploadFiles(el.quickFileInput.files);
      el.quickFileInput.value = "";
    });

    el.docsDropzone.addEventListener("click", () => el.modalFileInput.click());
    el.modalFileInput.addEventListener("change", () => {
      uploadFiles(el.modalFileInput.files);
      el.modalFileInput.value = "";
    });
    el.docsDropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      el.docsDropzone.classList.add("dragover");
    });
    el.docsDropzone.addEventListener("dragleave", () => el.docsDropzone.classList.remove("dragover"));
    el.docsDropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      el.docsDropzone.classList.remove("dragover");
      uploadFiles(e.dataTransfer.files);
    });

    el.settingTemp.addEventListener("input", () => {
      el.tempValue.textContent = Number(el.settingTemp.value).toFixed(1);
    });
    el.settingsForm.addEventListener("submit", saveSettings);
    el.testConnectionBtn.addEventListener("click", runConnectionTest);
  }

  // ---------- Bootstrap ----------

  async function init() {
    applyTheme(localStorage.getItem("chelvamro-theme") || "light");
    bindEvents();

    try {
      const [modesData, settingsData] = await Promise.all([
        api("/api/modes"),
        api("/api/settings"),
      ]);
      state.modes = modesData.modes || [];
      state.settings = settingsData;
      renderModes();
      renderProviderPill();
      await Promise.all([refreshConversations(), refreshDocuments()]);
    } catch (err) {
      showToast(`Failed to initialize ChelvamRo: ${err.message}`, "error");
    }
  }

  init();
})();
