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

def test_kyc_scenario_actions():
    dom = {
        "title": "Citizen KYC Verification",
        "url": "http://localhost:5000/pages/kyc-form.html",
        "elements": [
            {"id": 1, "tagName": "input", "name": "fullname", "selector": "#name-input"},
            {"id": 2, "tagName": "input", "name": "phone", "selector": "#phone-input"},
            {"id": 3, "tagName": "input", "name": "email", "selector": "#email-input"},
            {"id": 4, "tagName": "textarea", "name": "address", "selector": "#address-input"},
            {"id": 5, "tagName": "input", "name": "consent", "selector": "#consent-check"},
            {"id": 6, "tagName": "button", "name": "submit", "text": "Verify & Complete KYC", "selector": "#submit-kyc-btn"}
        ]
    }
    res = run_mock_reasoning("Fill KYC form", dom, [])
    actions = res["actions"]
    assert len(actions) >= 4
    action_types = [a["action"] for a in actions]
    assert "type" in action_types
    assert "click" in action_types

def test_medical_scenario_actions():
    dom = {
        "title": "Apex Care Patient Portal",
        "url": "http://localhost:5000/pages/medical-portal.html",
        "elements": [
            {"id": 1, "tagName": "button", "text": "Download Summary PDF", "selector": "#download-summary-btn"},
            {"id": 2, "tagName": "button", "text": "View Lab Results", "selector": "#view-records-tab-btn"}
        ]
    }
    res = run_mock_reasoning("Review medical portal and summarize", dom, [])
    actions = res["actions"]
    assert len(actions) >= 2
    assert any(a["action"] == "scroll" for a in actions)

def test_checkout_scenario_actions():
    dom = {
        "title": "NovaStore Secure Checkout",
        "url": "http://localhost:5000/pages/checkout.html",
        "elements": [
            {"id": 1, "tagName": "input", "name": "fullname", "selector": "#fullname"},
            {"id": 2, "tagName": "input", "name": "email", "selector": "#email"},
            {"id": 3, "tagName": "input", "name": "address", "selector": "#address"},
            {"id": 4, "tagName": "button", "name": "place order", "text": "Place Order & Pay $149.00", "selector": "#place-order-btn"}
        ]
    }
    res = run_mock_reasoning("Proceed through checkout", dom, [])
    actions = res["actions"]
    assert len(actions) >= 3
    assert any(a["action"] == "click" for a in actions)

def test_autonomous_generic_form_synthesis():
    from server.vlm.action_parser import synthesize_autonomous_form_actions, parse_vlm_response
    generic_dom = {
        "title": "Universal University Application Portal",
        "url": "https://example.edu/apply",
        "elements": [
            {"id": 1, "tagName": "input", "name": "applicant_name", "type": "text"},
            {"id": 2, "tagName": "input", "name": "contact_phone", "type": "tel"},
            {"id": 3, "tagName": "input", "name": "student_email", "type": "email"},
            {"id": 4, "tagName": "input", "name": "residence_city", "type": "text"},
            {"id": 5, "tagName": "input", "name": "postal_code", "type": "text"},
            {"id": 6, "tagName": "textarea", "name": "statement_notes"},
            {"id": 7, "tagName": "input", "name": "terms_consent", "type": "checkbox"},
            {"id": 8, "tagName": "button", "text": "Submit Application", "role": "button"}
        ]
    }
    actions = synthesize_autonomous_form_actions(generic_dom, "Autonomously fill all form fields")
    assert len(actions) == 8
    # 6 type actions (inputs/textarea), 1 checkbox click, 1 submit button click
    type_actions = [a for a in actions if a["action"] == "type"]
    click_actions = [a for a in actions if a["action"] == "click"]
    assert len(type_actions) == 6
    assert len(click_actions) == 2
    assert actions[-1]["targetId"] == 8
    assert "Submit" in actions[-1]["description"]
