from __future__ import annotations

from pathlib import Path

from dotenv import load_dotenv
from pydantic import AnyHttpUrl
from pydantic_settings import BaseSettings, SettingsConfigDict

# Load .env (preferred) or .env.example into os.environ so that non-prefixed
# vars like OPENAI_API_KEY are visible to os.getenv() everywhere, including
# in Celery workers and provider.py which is instantiated at import time.
_base = Path(__file__).resolve().parent.parent.parent
for _f in (".env", ".env.example"):
    if (_base / _f).exists():
        load_dotenv(_base / _f, override=False)
        break


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="CONTEXTFLOW_",
        env_file=(".env", ".env.example"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    env: str = "local"

    api_host: str = "0.0.0.0"
    api_port: int = 8000
    cors_origins: str = "http://localhost:5173"

    jwt_issuer: str = "contextflow"
    jwt_audience: str = "contextflow-users"
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_ttl_seconds: int = 3600

    database_url: str = "postgresql+asyncpg://contextflow:contextflow@localhost:5432/contextflow"
    redis_url: str = "redis://localhost:6379/0"

    storage_driver: str = "local"
    storage_local_root: str = "./.data/storage"

    vector_store_driver: str = "faiss"
    vector_store_root: str = "./.data/vectorstore"

    # LLM provider: "openai" or "ollama"
    llm_provider: str = "openai"

    openai_chat_model: str = "gpt-4.1"
    openai_vision_model: str = "gpt-4.1"
    openai_embedding_model: str = "text-embedding-3-large"

    ollama_base_url: str = "http://localhost:11434/v1"
    ollama_chat_model: str = "llama3"
    ollama_embedding_model: str = "nomic-embed-text"
    ollama_embedding_dim: int = 768

    celery_task_always_eager: bool = False

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


settings = Settings()

