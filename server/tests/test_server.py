"""
PrivacyLens - Server Pytest Suite
Tests health endpoint, analyze endpoint, mock agent, and safety parser.
"""

from fastapi.testclient import TestClient
from server.main import app
from server.vlm.action_parser import parse_vlm_response, sanitize_and_validate_actions
from server.vlm.mock_agent import run_mock_reasoning

client = TestClient(app)

def test_health_endpoint():
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "PrivacyLens-VLM-Server"

def test_analyze_endpoint_mock():
    payload = {
        "task": "Fill KYC form",
        "screenshot_base64": "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
        "dom_context": {
            "title": "KYC Portal",
            "url": "http://localhost:5000/pages/kyc-form.html",
            "domain": "localhost",
            "elements": [
                {"id": 1, "tagName": "input", "role": "input", "name": "fullname", "text": "", "placeholder": "Your name", "selector": "#name-input"},
                {"id": 2, "tagName": "input", "role": "input", "name": "phone", "text": "", "placeholder": "Phone", "selector": "#phone-input"},
                {"id": 3, "tagName": "button", "role": "button", "name": "submit", "text": "Verify & Complete KYC", "selector": "#submit-kyc-btn"}
            ]
        },
        "redaction_manifest": [
            {"type": "AADHAAR", "bbox": {"x": 100, "y": 200, "width": 120, "height": 30}}
        ]
    }
    response = client.post("/api/analyze", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert len(data["actions"]) > 0
    assert data["redacted_items_count"] == 1

def test_benchmark_endpoint():
    payload = {
        "ground_truth_pii": ["CREDIT_CARD", "AADHAAR", "PASSWORD"],
        "detected_pii": ["CREDIT_CARD", "AADHAAR", "PASSWORD"],
        "client_cpu_percent": 6.5,
        "client_memory_mb": 55.0,
        "pii_scan_latency_ms": 10.0,
        "redaction_latency_ms": 15.0,
        "server_vlm_latency_ms": 450.0
    }
    response = client.post("/api/benchmark/evaluate", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["metrics"]["pii_f1_score"] == 100.0
    assert data["metrics"]["sih_composite_score"] > 90.0

def test_safety_guardrails():
    dangerous = [
        {"action": "click", "description": "Delete account right now"},
        {"action": "type", "description": "Format Drive C: /force"}
    ]
    safe = sanitize_and_validate_actions(dangerous)
    assert len(safe) == 0
