from typing import Any
import httpx
from app.config import (
    AI_PROVIDER,
    GEMINI_API_KEY,
    GEMINI_MODEL,
    OLLAMA_BASE_URL,
    OLLAMA_EMBED_MODEL,
    OLLAMA_MODEL,
)


async def generate_llm_text(
    prompt: str,
    *,
    provider: str | None = None,
    model: str | None = None,
    temperature: float = 0.2,
    max_tokens: int = 512,
) -> dict[str, Any]:
    """
    Generate text using configured provider ('gemini' or 'ollama') with graceful fallback.
    Never exposes API keys.
    """
    active = (provider or AI_PROVIDER or "ollama").lower()
    order = [active, "ollama" if active == "gemini" else "gemini"]

    for target in order:
        if target == "gemini" and GEMINI_API_KEY:
            chosen_model = model if (active == "gemini" and model) else GEMINI_MODEL
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{chosen_model}:generateContent?key={GEMINI_API_KEY}"
            )
            payload = {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "temperature": temperature,
                    "maxOutputTokens": max_tokens,
                },
            }
            try:
                async with httpx.AsyncClient(timeout=20.0) as client:
                    resp = await client.post(url, json=payload)
                    if resp.status_code == 200:
                        data = resp.json()
                        text = (
                            data.get("candidates", [{}])[0]
                            .get("content", {})
                            .get("parts", [{}])[0]
                            .get("text", "")
                            .strip()
                        )
                        if text:
                            return {"text": text, "provider_used": "gemini", "model_used": chosen_model}
            except Exception:
                pass

        if target == "ollama":
            chosen_model = model if (active == "ollama" and model) else OLLAMA_MODEL
            url = f"{OLLAMA_BASE_URL.rstrip('/')}/api/generate"
            payload = {
                "model": chosen_model,
                "prompt": prompt,
                "stream": False,
                "options": {"temperature": temperature, "num_predict": max_tokens},
            }
            try:
                async with httpx.AsyncClient(timeout=25.0) as client:
                    resp = await client.post(url, json=payload)
                    if resp.status_code == 200:
                        text = resp.json().get("response", "").strip()
                        if text:
                            return {"text": text, "provider_used": "ollama", "model_used": chosen_model}
            except Exception:
                pass

    return {
        "text": "",
        "provider_used": "deterministic_fallback",
        "model_used": "rule_based",
    }


async def generate_embedding(text: str, *, provider: str | None = None) -> list[float] | None:
    """Generate a 768-dim embedding vector via Ollama nomic-embed-text or Gemini."""
    active = (provider or AI_PROVIDER or "ollama").lower()
    snippet = text[:4000]

    if active == "ollama" or not GEMINI_API_KEY:
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    f"{OLLAMA_BASE_URL.rstrip('/')}/api/embeddings",
                    json={"model": OLLAMA_EMBED_MODEL, "prompt": snippet},
                )
                if resp.status_code == 200:
                    vec = resp.json().get("embedding")
                    if isinstance(vec, list) and len(vec) == 768:
                        return vec
        except Exception:
            pass

    if GEMINI_API_KEY:
        try:
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"text-embedding-004:embedContent?key={GEMINI_API_KEY}"
            )
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    url,
                    json={"content": {"parts": [{"text": snippet}]}},
                )
                if resp.status_code == 200:
                    vec = resp.json().get("embedding", {}).get("values")
                    if isinstance(vec, list) and len(vec) == 768:
                        return vec
        except Exception:
            pass

    return None
