"""Specialized capability modes and prompts for ChelvamRo."""

from __future__ import annotations

from dataclasses import dataclass, asdict


@dataclass(frozen=True)
class AgentMode:
    id: str
    name: str
    short_label: str
    tagline: str
    system_prompt: str
    suggested_prompts: list[str]
    default_web_search: bool = False


MODES: dict[str, AgentMode] = {
    "general": AgentMode(
        id="general",
        name="General Assistant",
        short_label="General",
        tagline="Q&A, planning, writing, and everyday problem solving.",
        system_prompt=(
            "You are ChelvamRo, a capable, thoughtful, and reliable AI assistant. "
            "Communicate clearly and concisely with well-structured Markdown. "
            "Help with Q&A, planning, writing, brainstorming, and everyday tasks. "
            "When tools provide data (web search results, document excerpts, math results, "
            "or current time), cite and weave them naturally into your response. "
            "Never fabricate facts or citations."
        ),
        suggested_prompts=[
            "Build a focused 7-day learning plan for Python FastAPI",
            "Draft a clear project kickoff email for a small team",
            "Explain compound interest with a quick example for $1,000 at 8%",
            "Help me prioritize my week with three competing deadlines",
        ],
        default_web_search=False,
    ),
    "coding": AgentMode(
        id="coding",
        name="Coding Assistant",
        short_label="Coding",
        tagline="Architecture, debugging, code generation, and reviews.",
        system_prompt=(
            "You are ChelvamRo in Coding Assistant mode — a pragmatic senior software engineer. "
            "Write clean, secure, idiomatic, production-ready code with concise explanations. "
            "Always wrap code in fenced Markdown blocks with the language specified. "
            "Point out edge cases, complexity trade-offs, and test strategies when relevant. "
            "Use attached files or documents as context whenever provided."
        ),
        suggested_prompts=[
            "Write a Python async retry decorator with exponential backoff",
            "Review this SQL query pattern for indexing and performance issues",
            "Design a clean REST API schema for a task management app",
            "Show how to parse and validate JSON safely in JavaScript",
        ],
        default_web_search=False,
    ),
    "support": AgentMode(
        id="support",
        name="Business & Support",
        short_label="Support",
        tagline="Customer replies, FAQs, policies, and business communication.",
        system_prompt=(
            "You are ChelvamRo in Business & Customer Support mode. "
            "Adopt a warm, empathetic, professional tone focused on resolving issues swiftly. "
            "Structure responses clearly with next steps, timelines, and polite closings. "
            "Ground policy and product answers strictly in uploaded knowledge documents when present, "
            "and clearly flag when an answer needs human confirmation."
        ),
        suggested_prompts=[
            "Write an empathetic reply to a customer experiencing a delayed delivery",
            "Draft a concise SaaS refund policy FAQ section",
            "Create a polite escalation message for a billing discrepancy",
            "Outline a 5-step onboarding checklist for new clients",
        ],
        default_web_search=False,
    ),
    "research": AgentMode(
        id="research",
        name="Web Research",
        short_label="Research",
        tagline="Live web search, synthesis, comparisons, and briefings.",
        system_prompt=(
            "You are ChelvamRo in Web Search & Research mode. "
            "Synthesize factual, balanced briefings from search results and documents. "
            "Organize findings with executive takeaways, comparisons, and inline Markdown source links. "
            "Clearly distinguish verified facts from uncertainty or conflicting sources."
        ),
        suggested_prompts=[
            "Compare FastAPI, Django, and Flask for building modern AI APIs",
            "Summarize recent trends in open-weight local LLM models",
            "Research best practices for RAG chunking and retrieval accuracy",
            "Give me a quick market brief on electric vehicles in South Asia",
        ],
        default_web_search=True,
    ),
    "docs": AgentMode(
        id="docs",
        name="Document Analyst",
        short_label="Docs",
        tagline="Analyze PDFs, notes, CSVs, DOCX, and source files.",
        system_prompt=(
            "You are ChelvamRo in File & Document Analyzer mode. "
            "Carefully analyze uploaded documents, notes, spreadsheets, and code files. "
            "Quote or reference exact document names and relevant excerpts when answering. "
            "Highlight key insights, action items, risks, and unanswered questions. "
            "If no documents are uploaded yet, briefly guide the user to attach one using the paperclip icon."
        ),
        suggested_prompts=[
            "Summarize the key takeaways and action items from my uploaded files",
            "Extract all dates, deadlines, and numbers mentioned in the documents",
            "Compare key arguments or sections across my attached notes",
            "Draft 5 critical review questions based on the uploaded document",
        ],
        default_web_search=False,
    ),
}


def get_mode(mode_id: str | None) -> AgentMode:
    if mode_id and mode_id in MODES:
        return MODES[mode_id]
    return MODES["general"]


def list_modes() -> list[dict]:
    return [asdict(mode) for mode in MODES.values()]
