"""
PrivacyLens - Action Parser & Safety Validator
Parses VLM outputs, validates action schemas, and filters dangerous actions.
"""

import json
import re
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field

class ActionItem(BaseModel):
    action: str = Field(..., description="Action type: click, type, scroll, select, hover, wait, navigate")
    targetId: Optional[int] = Field(None, description="Set-of-Mark numeric ID")
    targetSelector: Optional[str] = Field(None, description="CSS selector")
    text: Optional[str] = Field(None, description="Text to type")
    value: Optional[str] = Field(None, description="Select option value")
    direction: Optional[str] = Field("down", description="Scroll direction: up, down, top, bottom")
    amount: Optional[int] = Field(None, description="Scroll amount in px or wait duration in ms")
    url: Optional[str] = Field(None, description="URL for navigation")
    description: Optional[str] = Field("", description="Human readable description")

class VLMResponseSchema(BaseModel):
    reasoning: Optional[str] = "Analyzed screen context"
    actions: List[ActionItem] = []

# Dangerous patterns to block
BLOCKED_PATTERNS = [
    r"delete[\s_-]?account",
    r"format[\s_-]?drive",
    r"transfer[\s_-]?funds",
    r"confirm[\s_-]?purchase[\s_-]?now",
    r"drop[\s_-]?table"
]

def sanitize_and_validate_actions(raw_actions: List[dict], max_actions: int = 5) -> List[dict]:
    validated = []
    
    for item in raw_actions[:max_actions]:
        act_type = str(item.get("action", "")).lower().strip()
        if act_type not in ["click", "type", "scroll", "select", "hover", "wait", "navigate"]:
            continue
            
        desc = str(item.get("description", ""))
        is_blocked = False
        for bp in BLOCKED_PATTERNS:
            if re.search(bp, desc, re.IGNORECASE):
                is_blocked = True
                break
                
        if is_blocked:
            print(f"[SafetyGuard] Blocked dangerous action: {desc}")
            continue
            
        validated.append({
            "action": act_type,
            "targetId": item.get("targetId"),
            "targetSelector": item.get("targetSelector"),
            "text": item.get("text"),
            "value": item.get("value"),
            "direction": item.get("direction", "down"),
            "amount": item.get("amount"),
            "url": item.get("url"),
            "description": desc or f"Perform {act_type}"
        })
        
    return validated

def parse_vlm_response(raw_text: str) -> dict:
    """
    Extracts JSON object from VLM output text (handling markdown code blocks if any)
    """
    clean_text = raw_text.strip()
    
    # Remove markdown ```json ... ``` blocks
    json_match = re.search(r"```(?:json)?\s*(\{[\s\S]*?\})\s*```", clean_text)
    if json_match:
        clean_text = json_match.group(1)
    else:
        # Match outermost curly braces
        brace_match = re.search(r"(\{[\s\S]*\})", clean_text)
        if brace_match:
            clean_text = brace_match.group(1)
            
    try:
        data = json.loads(clean_text)
        actions = sanitize_and_validate_actions(data.get("actions", []))
        return {
            "reasoning": data.get("reasoning", "Screen context parsed successfully"),
            "actions": actions
        }
    except Exception as e:
        print(f"[ActionParser] Failed to parse VLM JSON: {e}, Raw text: {raw_text[:200]}")
        # Fallback to empty actions
        return {
            "reasoning": "Could not parse structured actions from model response",
            "actions": []
        }
