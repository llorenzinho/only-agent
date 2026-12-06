from functools import lru_cache
from pathlib import Path

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')

    # Any Pydantic AI model string; the provider reads its own key (e.g. GOOGLE_API_KEY).
    llm_model: str = 'google:gemini-3.5-flash-lite'
    database_url: str = 'sqlite+aiosqlite:///./dev.db'
    daily_token_budget: int = 500_000
    allowed_origins: list[str] = []
    logfire_token: SecretStr | None = None
    widget_dir: Path = Path('static/widget')

    max_message_chars: int = 2000
    max_messages: int = 40
    max_context_bytes: int = 64_000
    max_body_bytes: int = 160_000
    max_tools: int = 16
    request_limit: int = 5
    # Below goserve's 60s write timeout so a run never gets cut mid-stream.
    run_timeout_s: float = 50


@lru_cache
def get_settings() -> Settings:
    return Settings()
