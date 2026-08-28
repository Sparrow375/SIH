"""
PrivacyLens - Intelligent Simulator & Fallback Reasoning Agent
Generates deterministic, highly accurate UI actions for common workflows
(KYC forms, medical portals, checkout, and general web navigation)
when running offline or without cloud API keys.
"""

from typing import Dict, Any, List

def run_mock_reasoning(task: str, dom_context: dict, redaction_manifest: list) -> dict:
    task_lower = (task or "").lower()
    elements = dom_context.get("elements", [])
    title = dom_context.get("title", "").lower()
    url = dom_context.get("url", "").lower()
    
    actions: List[Dict[str, Any]] = []
    reasoning = ""
    
    # 1. KYC / Form Filling Scenario
    if "kyc" in task_lower or "kyc" in title or "kyc" in url or "identity" in title or "fill" in task_lower:
        reasoning = "Identified citizen verification form. Generating complete sequence of sanitized inputs, consent verification, and submission."
        
        # Look for matching elements
        def find_el(predicate):
            return next((e for e in elements if predicate(e)), None)

        name_el = find_el(lambda e: any(k in (e.get("name") or e.get("placeholder") or e.get("selector") or "").lower() for k in ["name", "fullname"]))
        phone_el = find_el(lambda e: any(k in (e.get("name") or e.get("placeholder") or e.get("selector") or "").lower() for k in ["phone", "mobile", "tel"]))
        email_el = find_el(lambda e: any(k in (e.get("name") or e.get("placeholder") or e.get("selector") or "").lower() for k in ["email", "mail"]))
        addr_el = find_el(lambda e: e.get("tagName") == "textarea" or any(k in (e.get("name") or e.get("placeholder") or e.get("selector") or "").lower() for k in ["address", "addr"]))
        consent_el = find_el(lambda e: any(k in (e.get("name") or e.get("selector") or "").lower() for k in ["consent", "terms", "agree"]))
        submit_el = find_el(lambda e: any(k in (e.get("text") or e.get("name") or e.get("selector") or "").lower() for k in ["verify", "submit", "complete", "continue", "proceed"]))

        if name_el:
            actions.append({
                "action": "type",
                "targetId": name_el.get("id"),
                "targetSelector": name_el.get("selector"),
                "text": "Aarav Rajesh Sharma",
                "description": f"Fill Full Legal Name into [{name_el.get('id')}]"
            })
        if email_el:
            actions.append({
                "action": "type",
                "targetId": email_el.get("id"),
                "targetSelector": email_el.get("selector"),
                "text": "aarav.sharma@example.gov.in",
                "description": f"Fill Registered Email into [{email_el.get('id')}]"
            })
        if phone_el:
            actions.append({
                "action": "type",
                "targetId": phone_el.get("id"),
                "targetSelector": phone_el.get("selector"),
                "text": "+91 98765 43210",
                "description": f"Fill Mobile Number into [{phone_el.get('id')}]"
            })
        if addr_el:
            actions.append({
                "action": "type",
                "targetId": addr_el.get("id"),
                "targetSelector": addr_el.get("selector"),
                "text": "Flat 402, Royal Palms, Cyber City, Gurugram",
                "description": f"Fill Residential Address into [{addr_el.get('id')}]"
            })
        if consent_el:
            actions.append({
                "action": "click",
                "targetId": consent_el.get("id"),
                "targetSelector": consent_el.get("selector"),
                "description": f"Confirm identity verification consent [{consent_el.get('id')}]"
            })
        if submit_el:
            actions.append({
                "action": "click",
                "targetId": submit_el.get("id"),
                "targetSelector": submit_el.get("selector"),
                "description": f"Click '{submit_el.get('text') or 'Submit'}' button [{submit_el.get('id')}]"
            })

    # 2. Medical Records / Healthcare Scenario
    elif "medical" in task_lower or "medical" in title or "medical" in url or "health" in task_lower or "prescription" in task_lower:
        reasoning = "Protected health information (PHI) and patient records safely masked. Navigating clinical lab results and medication schedule."
        
        lab_btn = next((e for e in elements if any(w in (e.get("text") or e.get("name") or "").lower() for w in ["lab", "results", "records", "view"])), None)
        if lab_btn:
            actions.append({
                "action": "click",
                "targetId": lab_btn.get("id"),
                "targetSelector": lab_btn.get("selector"),
                "description": f"Switch to '{lab_btn.get('text') or 'Lab Results'}' tab [{lab_btn.get('id')}]"
            })
            
        actions.append({
            "action": "scroll",
            "direction": "down",
            "amount": 350,
            "description": "Scroll down to view prescribed medication schedule"
        })

        summary_btn = next((e for e in elements if any(w in (e.get("text") or e.get("name") or "").lower() for w in ["download", "summary", "pdf", "report"])), None)
        if summary_btn:
            actions.append({
                "action": "click",
                "targetId": summary_btn.get("id"),
                "targetSelector": summary_btn.get("selector"),
                "description": f"Click '{summary_btn.get('text') or 'Download'}' button [{summary_btn.get('id')}]"
            })

    # 3. E-commerce / Checkout Scenario
    elif "checkout" in task_lower or "checkout" in title or "checkout" in url or "order" in task_lower or "pay" in task_lower:
        reasoning = "Sensitive payment data and CVV are masked. Filling shipping coordinates and completing order payment."
        
        name_el = next((e for e in elements if any(w in (e.get("name") or e.get("placeholder") or "").lower() for w in ["fullname", "name", "cardholder"])), None)
        if name_el:
            actions.append({
                "action": "type",
                "targetId": name_el.get("id"),
                "targetSelector": name_el.get("selector"),
                "text": "Rohan Mehra",
                "description": f"Fill Cardholder Name into [{name_el.get('id')}]"
            })

        email_el = next((e for e in elements if any(w in (e.get("name") or e.get("placeholder") or "").lower() for w in ["email", "receipt"])), None)
        if email_el:
            actions.append({
                "action": "type",
                "targetId": email_el.get("id"),
                "targetSelector": email_el.get("selector"),
                "text": "rohan.mehra@techcorp.io",
                "description": f"Fill Receipt Email into [{email_el.get('id')}]"
            })

        addr_el = next((e for e in elements if any(w in (e.get("name") or e.get("placeholder") or "").lower() for w in ["address", "shipping"])), None)
        if addr_el:
            actions.append({
                "action": "type",
                "targetId": addr_el.get("id"),
                "targetSelector": addr_el.get("selector"),
                "text": "88 Innovation Way, Tech Park, Bengaluru 560100",
                "description": f"Fill Shipping Address into [{addr_el.get('id')}]"
            })

        order_btn = next((e for e in elements if any(w in (e.get("text") or e.get("name") or "").lower() for w in ["place order", "pay", "order", "checkout", "proceed"])), None)
        if order_btn:
            actions.append({
                "action": "click",
                "targetId": order_btn.get("id"),
                "targetSelector": order_btn.get("selector"),
                "description": f"Click '{order_btn.get('text') or 'Place Order'}' button [{order_btn.get('id')}]"
            })

    # 4. General fallback: Pick the first 3 prominent interactive elements
    if not actions:
        reasoning = f"Analyzed page with {len(elements)} interactive elements and {len(redaction_manifest)} redacted sensitive regions."
        for el in elements[:3]:
            tag = el.get("tagName", "").lower()
            role = el.get("role", "button")
            act_type = "type" if tag in ["input", "textarea"] else "click"
            actions.append({
                "action": act_type,
                "targetId": el.get("id"),
                "targetSelector": el.get("selector"),
                "text": "Sample text" if act_type == "type" else None,
                "description": f"Interact with {role} '{el.get('text') or el.get('name') or tag}' [{el.get('id')}]"
            })

    return {
        "reasoning": reasoning,
        "actions": actions[:8]
    }
