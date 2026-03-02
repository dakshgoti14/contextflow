from __future__ import annotations

import base64
import hashlib
import os
from dataclasses import dataclass
from typing import Any

import numpy as np
import structlog
from openai import OpenAI, OpenAIError

from app.core.settings import settings

log = structlog.get_logger(__name__)


def _has_openai_key() -> bool:
    return bool(os.getenv("OPENAI_API_KEY") or "")


@dataclass(frozen=True)
class LLMCompletion:
    text: str
    cost_usd: float | None = None
    raw: dict[str, Any] | None = None


class LLMProvider:
    """
    Minimal abstraction for chat, vision, and embeddings.

    Provider selection (CONTEXTFLOW_LLM_PROVIDER env var):
    - "ollama"  → uses local Ollama via its OpenAI-compatible API (no key needed)
    - "openai"  → uses OpenAI API (requires OPENAI_API_KEY)
    - fallback  → deterministic mock mode when neither is available
    """

    def __init__(self) -> None:
        self._mode = self._detect_mode()
        self._client = self._build_client()
        log.info("llm_provider_init", mode=self._mode)

    def _detect_mode(self) -> str:
        preferred = settings.llm_provider.lower()
        if preferred == "ollama":
            return "ollama"
        if preferred == "openai" and _has_openai_key():
            return "openai"
        if _has_openai_key():
            return "openai"
        return "mock"

    def _build_client(self) -> OpenAI | None:
        if self._mode == "ollama":
            # Ollama exposes an OpenAI-compatible REST API
            return OpenAI(base_url=settings.ollama_base_url, api_key="ollama")
        if self._mode == "openai":
            return OpenAI()
        return None

    @property
    def is_mock(self) -> bool:
        return self._mode == "mock"

    @property
    def embedding_dim(self) -> int:
        if self._mode == "ollama":
            return settings.ollama_embedding_dim
        # text-embedding-3-large is 3072 dims; mock uses same default
        return 3072

    @property
    def _chat_model(self) -> str:
        if self._mode == "ollama":
            return settings.ollama_chat_model
        return settings.openai_chat_model

    @property
    def _vision_model(self) -> str:
        if self._mode == "ollama":
            # Ollama llama3 doesn't support vision; fall back to chat model
            return settings.ollama_chat_model
        return settings.openai_vision_model

    @property
    def _embedding_model(self) -> str:
        if self._mode == "ollama":
            return settings.ollama_embedding_model
        return settings.openai_embedding_model

    def _mock_text(self, prompt: str) -> str:
        h = hashlib.sha256(prompt.encode("utf-8")).hexdigest()[:12]
        return f"[mock:{h}] {prompt[:400]}"

    def _mock_embedding(self, text: str, dim: int = 3072) -> list[float]:
        seed = int(hashlib.sha256(text.encode("utf-8")).hexdigest()[:8], 16)
        rng = np.random.default_rng(seed)
        v = rng.normal(size=(dim,)).astype(np.float32)
        v /= np.linalg.norm(v) + 1e-9
        return v.tolist()

    def chat(self, *, system: str, user: str) -> LLMCompletion:
        if self._client is None:
            return LLMCompletion(text=self._mock_text(user))
        try:
            r = self._client.chat.completions.create(
                model=self._chat_model,
                messages=[
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
            )
            text = (r.choices[0].message.content or "").strip()
            return LLMCompletion(text=text, raw=r.model_dump())
        except (OpenAIError, Exception) as e:
            log.warning("llm_chat_error_fallback_to_mock", mode=self._mode, error=str(e)[:120])
            return LLMCompletion(text=self._mock_text(user))

    def vision(self, *, system: str, user: str, image_bytes: bytes, image_mime: str) -> LLMCompletion:
        if self._client is None:
            return LLMCompletion(text=self._mock_text(user))
        try:
            b64 = base64.b64encode(image_bytes).decode("utf-8")
            r = self._client.chat.completions.create(
                model=self._vision_model,
                messages=[
                    {"role": "system", "content": system},
                    {
                        "role": "user",
                        "content": [
                            {"type": "text", "text": user},
                            {"type": "image_url", "image_url": {"url": f"data:{image_mime};base64,{b64}"}},
                        ],
                    },
                ],
            )
            text = (r.choices[0].message.content or "").strip()
            return LLMCompletion(text=text, raw=r.model_dump())
        except (OpenAIError, Exception) as e:
            log.warning("llm_vision_error_fallback_to_mock", mode=self._mode, error=str(e)[:120])
            return LLMCompletion(text=self._mock_text(user))

    def embed(self, *, text: str) -> list[float]:
        if self._client is None:
            return self._mock_embedding(text, dim=self.embedding_dim)
        try:
            r = self._client.embeddings.create(model=self._embedding_model, input=text)
            return list(r.data[0].embedding)
        except (OpenAIError, Exception) as e:
            log.warning("llm_embed_error_fallback_to_mock", mode=self._mode, error=str(e)[:120])
            return self._mock_embedding(text, dim=self.embedding_dim)


provider = LLMProvider()
