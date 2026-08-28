"""
PrivacyLens - Server Configuration
Manages VLM providers (Gemini, OpenAI, Claude, OpenRouter, Groq, local vLLM),
API keys, server ports, and fallback behavior.
"""

import os
from dotenv import load_dotenv
from pydantic import BaseModel

# Load environment variables from .env file
load_dotenv()

class ServerConfig(BaseModel):
    HOST: str = os.getenv("HOST", "0.0.0.0")
    PORT: int = int(os.getenv("PORT", "8000"))
    
    # Provider: "gemini" | "openai" | "claude" | "openrouter" | "vllm" | "mock"
    VLM_PROVIDER: str = os.getenv("VLM_PROVIDER", "gemini")
    
    # API Keys
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY", "")
    ANTHROPIC_API_KEY: str = os.getenv("ANTHROPIC_API_KEY", "")
    OPENROUTER_API_KEY: str = os.getenv("OPENROUTER_API_KEY", "")
    
    # Models
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-3.7-flash")
    OPENAI_MODEL: str = os.getenv("OPENAI_MODEL", "gpt-4o")
    VLLM_URL: str = os.getenv("VLLM_URL", "http://localhost:8000/v1")
    VLLM_MODEL: str = os.getenv("VLLM_MODEL", "Qwen/Qwen2.5-VL-7B-Instruct")
    
    # Safety & HITL
    ENABLE_SAFETY_GUARD: bool = True
    MAX_ACTIONS_PER_TURN: int = 10
    ALLOW_MOCK_FALLBACK: bool = True

config = ServerConfig()
