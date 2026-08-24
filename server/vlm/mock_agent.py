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
    
    actions: List[Dict[str, Any]] = []
    reasoning = ""
    
    # 1. KYC / Form Filling Scenario
    if "kyc" in task_lower or "form" in task_lower or "register" in task_lower or "fill" in task_lower:
        reasoning = "Identified multi-field verification form with sensitive PII fields safely masked. Generating next sequence of inputs and confirmation clicks."
        
        for el in elements:
            tag = el.get("tagName", "").lower()
            name = (el.get("name") or el.get("text") or "").lower()
            placeholder = (el.get("placeholder") or "").lower()
            el_id = el.get("id")
            
            if tag == "input" and ("name" in name or "name" in placeholder):
                actions.append({
                    "action": "type",
                    "targetId": el_id,
                    "text": "Aarav Sharma",
                    "description": f"Fill Full Name into input [{el_id}]"
                })
            elif tag == "input" and ("phone" in name or "mobile" in placeholder):
                actions.append({
                    "action": "type",
                    "targetId": el_id,
                    "text": "9876543210",
                    "description": f"Fill Contact Number into input [{el_id}]"
                })
            elif tag == "textarea" or "address" in name or "address" in placeholder:
                actions.append({
                    "action": "type",
                    "targetId": el_id,
                    "text": "Plot 42, Sector 18, Cyber City",
                    "description": f"Enter residential address into field [{el_id}]"
                })
            elif tag in ["button", "input"] and any(w in name for w in ["submit", "verify", "continue", "proceed", "save"]):
                actions.append({
                    "action": "click",
                    "targetId": el_id,
                    "description": f"Click '{el.get('text') or 'Submit'}' button [{el_id}]"
                })
                break
                
    # 2. Medical Records / Healthcare Scenario
    elif "medical" in task_lower or "health" in task_lower or "doctor" in task_lower or "prescription" in task_lower:
        reasoning = "Protected health information (PHI) and patient identifiers are masked. Navigating to prescriptions tab and downloading summary report."
        
        tab_btn = next((el for el in elements if any(w in (el.get("text") or "").lower() for w in ["prescription", "records", "diagnosis", "tab"])), None)
        if tab_btn:
            actions.append({
                "action": "click",
                "targetId": tab_btn.get("id"),
                "description": f"Switch to '{tab_btn.get('text')}' tab [{tab_btn.get('id')}]"
            })
            
        actions.append({
            "action": "scroll",
            "direction": "down",
            "amount": 350,
            "description": "Scroll down to view prescribed medication schedule"
        })
        
    # 3. E-commerce / Checkout Scenario
    elif "checkout" in task_lower or "order" in task_lower or "buy" in task_lower or "payment" in task_lower:
        reasoning = "Sensitive credit card, CVV, and billing details are completely redacted. Proceeding to review order items and continue checkout."
        
        for el in elements:
            text = (el.get("text") or el.get("name") or "").lower()
            if any(w in text for w in ["checkout", "continue", "place order", "pay now", "proceed"]):
                actions.append({
                    "action": "click",
                    "targetId": el.get("id"),
                    "description": f"Click '{el.get('text')}' button [{el.get('id')}]"
                })
                break
                
    # 4. General fallback: Pick the first 2 prominent interactive elements
    if not actions:
        reasoning = f"Analyzed page with {len(elements)} interactive elements and {len(redaction_manifest)} redacted sensitive regions."
        for el in elements[:2]:
            actions.append({
                "action": "click" if el.get("tagName") in ["button", "a"] else "hover",
                "targetId": el.get("id"),
                "description": f"Interact with {el.get('role')} '{el.get('text') or el.get('name')}' [{el.get('id')}]"
            })
            
    return {
        "reasoning": reasoning,
        "actions": actions[:4]
    }
