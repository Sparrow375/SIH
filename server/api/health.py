"""
PrivacyLens - Health API Endpoint
"""

from fastapi import APIRouter
from server.config import config

router = APIRouter()

@router.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "PrivacyLens-VLM-Server",
        "version": "1.0.0",
        "provider": config.VLM_PROVIDER,
        "gemini_configured": bool(config.GEMINI_API_KEY),
        "openai_configured": bool(config.OPENAI_API_KEY),
        "safety_guard": config.ENABLE_SAFETY_GUARD
    }
