"""Paramètres d'exécution et secrets, lus depuis l'environnement (jamais depuis le dépôt)."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

PACKAGE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = PACKAGE_DIR.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", secrets_dir=None
    )

    telegram_bot_token: SecretStr | None = None
    # Code d'appairage : le premier compte qui envoie "/start <code>" devient le propriétaire.
    telegram_pairing_code: SecretStr | None = None
    # Identifiant Telegram du propriétaire, si déjà connu (prioritaire sur l'appairage).
    telegram_owner_id: int | None = None

    anthropic_api_key: SecretStr | None = None

    imap_host: str | None = None
    imap_port: int = 993
    imap_user: str | None = None
    imap_password: SecretStr | None = None
    imap_folder: str = "INBOX"

    healthcheck_url: str | None = None

    data_dir: Path = Field(default=Path("./data"))
    config_dir: Path = Field(default=PROJECT_DIR / "config")
    knowledge_dir: Path = Field(default=PROJECT_DIR / "knowledge")
    log_level: str = "INFO"

    @property
    def db_path(self) -> Path:
        return self.data_dir / "autohunter.db"

    @property
    def imap_configured(self) -> bool:
        return bool(self.imap_host and self.imap_user and self.imap_password)

    @property
    def ai_configured(self) -> bool:
        return self.anthropic_api_key is not None and bool(self.anthropic_api_key.get_secret_value())


@lru_cache
def get_settings() -> Settings:
    return Settings()
