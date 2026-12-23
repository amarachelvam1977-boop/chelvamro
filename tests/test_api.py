"""API verification tests for ChelvamRo."""

from __future__ import annotations

import io
from fastapi.testclient import TestClient

from app.main import app


def test_health_and_modes():
    with TestClient(app) as client:
        r = client.get("/api/health")
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "ok"
        assert body["agent_name"] == "ChelvamRo"

        modes = client.get("/api/modes").json()["modes"]
        mode_ids = {m["id"] for m in modes}
        assert {"general", "coding", "support", "research", "docs"}.issubset(mode_ids)


def test_chat_calculator_and_history():
    with TestClient(app) as client:
        res = client.post(
            "/api/chat",
            json={"message": "calculate (120 * 5) + 42", "mode": "general"},
        )
        assert res.status_code == 200
        data = res.json()
        cid = data["conversation"]["id"]
        assert "642" in data["assistant_message"]["content"]
        assert any(t["name"] == "calculator" for t in data["assistant_message"]["tools"])

        conv = client.get(f"/api/conversations/{cid}")
        assert conv.status_code == 200
        assert len(conv.json()["messages"]) == 2

        # Clean up
        del_r = client.delete(f"/api/conversations/{cid}")
        assert del_r.status_code == 200


def test_document_upload_query_and_delete():
    with TestClient(app) as client:
        content = b"ChelvamRo launch roadmap: Phase 1 is API setup on January 15. Phase 2 is beta testing."
        upload = client.post(
            "/api/documents",
            files={"file": ("roadmap.txt", io.BytesIO(content), "text/plain")},
        )
        assert upload.status_code == 200
        doc_id = upload.json()["id"]

        chat_res = client.post(
            "/api/chat",
            json={
                "message": "When is Phase 1 on the roadmap?",
                "mode": "docs",
                "doc_ids": [doc_id],
            },
        )
        assert chat_res.status_code == 200
        body = chat_res.json()
        assert "January 15" in body["assistant_message"]["content"]
        assert any(t["name"] == "document_search" for t in body["assistant_message"]["tools"])

        # Clean up test artifacts
        client.delete(f"/api/conversations/{body['conversation']['id']}")
        del_doc = client.delete(f"/api/documents/{doc_id}")
        assert del_doc.status_code == 200


def test_settings_update_and_test():
    with TestClient(app) as client:
        upd = client.put(
            "/api/settings",
            json={"provider": "demo", "temperature": 0.5, "custom_instructions": "Be crisp."},
        )
        assert upd.status_code == 200
        assert upd.json()["active_provider"] == "demo"
        assert upd.json()["temperature"] == 0.5

        test_r = client.post("/api/settings/test")
        assert test_r.status_code == 200
        assert test_r.json()["ok"] is True

        # Reset provider to auto
        client.put("/api/settings", json={"provider": "auto", "temperature": 0.7, "custom_instructions": ""})


def test_index_served():
    with TestClient(app) as client:
        r = client.get("/")
        assert r.status_code == 200
        assert "ChelvamRo" in r.text
