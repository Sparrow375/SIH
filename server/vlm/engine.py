"""
PrivacyLens - Multi-Provider VLM Inference Engine
Connects to Cloud VLMs (Gemini, OpenAI, Claude, OpenRouter) or Local vLLM
with automatic fallback to the intelligent mock agent.
"""

import os
import json
import base64
import requests
from typing import Dict, Any
from server.config import config
from server.vlm.prompts import SYSTEM_PROMPT, format_user_prompt
from server.vlm.action_parser import parse_vlm_response
from server.vlm.mock_agent import run_mock_reasoning

class VLMEngine:
    def __init__(self):
        self.provider = config.VLM_PROVIDER
        print(f"[VLMEngine] Initialized with default provider: {self.provider}")

    def _call_gemini(self, prompt: str, image_base64: str) -> str:
        """Call Google Gemini Multimodal REST API"""
        api_key = config.GEMINI_API_KEY or os.getenv("GEMINI_API_KEY")
        if not api_key:
            raise ValueError("GEMINI_API_KEY not configured")

        # Strip base64 prefix if present
        clean_b64 = image_base64.split(",")[-1] if "," in image_base64 else image_base64
        
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{config.GEMINI_MODEL}:generateContent?key={api_key}"
        
        payload = {
            "systemInstruction": {
                "parts": [{"text": SYSTEM_PROMPT}]
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [
                        {"text": prompt},
                        {
                            "inlineData": {
                                "mimeType": "image/png",
                                "data": clean_b64
                            }
                        }
                    ]
                }
            ],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json"
            }
        }
        
        resp = requests.post(url, json=payload, timeout=25)
        resp.raise_for_status()
        data = resp.json()
        
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        return text

    def _call_openai(self, prompt: str, image_base64: str) -> str:
        """Call OpenAI GPT-4o Vision API"""
        api_key = config.OPENAI_API_KEY or os.getenv("OPENAI_API_KEY")
        if not api_key:
            raise ValueError("OPENAI_API_KEY not configured")

        img_url = image_base64 if image_base64.startswith("data:") else f"data:image/png;base64,{image_base64}"

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json"
        }

        payload = {
            "model": config.OPENAI_MODEL,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": img_url, "detail": "high"}}
                    ]
                }
            ],
            "response_format": {"type": "json_object"},
            "temperature": 0.2
        }

        resp = requests.post("https://api.openai.com/v1/chat/completions", headers=headers, json=payload, timeout=30)
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"]

    def _call_vllm(self, prompt: str, image_base64: str) -> str:
        """Call Local/Hosted vLLM Qwen2.5-VL endpoint"""
        img_url = image_base64 if image_base64.startswith("data:") else f"data:image/png;base64,{image_base64}"
        
        payload = {
            "model": config.VLLM_MODEL,
            "messages": [
                {"role": "system", "content": SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": prompt},
                        {"type": "image_url", "image_url": {"url": img_url}}
                    ]
                }
            ],
            "temperature": 0.2
        }
        
        resp = requests.post(f"{config.VLLM_URL}/chat/completions", json=payload, timeout=30)
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"]

    def analyze(
        self,
        task: str,
        image_base64: str,
        dom_context: dict,
        redaction_manifest: list
    ) -> Dict[str, Any]:
        """
        Executes vision reasoning across the configured provider with automatic fallback
        """
        prompt = format_user_prompt(task, dom_context, redaction_manifest)
        raw_output = None
        used_provider = self.provider

        # Attempt primary provider
        try:
            if self.provider == "gemini":
                raw_output = self._call_gemini(prompt, image_base64)
            elif self.provider == "openai":
                raw_output = self._call_openai(prompt, image_base64)
            elif self.provider == "vllm":
                raw_output = self._call_vllm(prompt, image_base64)
        except Exception as e:
            print(f"[VLMEngine] Provider '{self.provider}' call failed: {e}. Falling back to mock agent.")
            used_provider = "mock_agent"

        # Fallback if no output
        if not raw_output:
            used_provider = "mock_agent"
            result = run_mock_reasoning(task, dom_context, redaction_manifest)
            result["provider"] = used_provider
            return result

        parsed = parse_vlm_response(raw_output)
        parsed["provider"] = used_provider
        return parsed

vlm_engine = VLMEngine()
