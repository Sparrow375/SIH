"""
PrivacyLens - Analyze API Endpoint
Receives sanitized payload, forwards to VLM engine, returns structured action list.
"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field
from typing import Dict, Any, List, Optional
from server.vlm.engine import vlm_engine

router = APIRouter()

class AnalyzeRequest(BaseModel):
    task: str = Field(..., description="User's natural language goal")
    screenshot_base64: str = Field(..., description="Redacted lossless PNG screenshot in base64")
    dom_context: Dict[str, Any] = Field(default_factory=dict, description="Structured DOM element context with SoM IDs")
    redaction_manifest: List[Dict[str, Any]] = Field(default_factory=list, description="Audit manifest of redacted regions")
    viewport: Optional[Dict[str, int]] = Field(default_factory=dict, description="Viewport dimensions")

class AnalyzeResponse(BaseModel):
    success: bool
    reasoning: str
    actions: List[Dict[str, Any]]
    provider: str
    redacted_items_count: int

@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze_screen_state(req: AnalyzeRequest):
    try:
        if not req.screenshot_base64:
            raise HTTPException(status_code=400, detail="Missing screenshot_base64 payload")

        # Process through VLM reasoning engine
        result = vlm_engine.analyze(
            task=req.task,
            image_base64=req.screenshot_base64,
            dom_context=req.dom_context,
            redaction_manifest=req.redaction_manifest
        )

        return AnalyzeResponse(
            success=True,
            reasoning=result.get("reasoning", "Completed screen analysis"),
            actions=result.get("actions", []),
            provider=result.get("provider", "vlm"),
            redacted_items_count=len(req.redaction_manifest)
        )
    except Exception as e:
        print(f"[AnalyzeAPI] Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))
