from pathlib import Path

import pytest

from autohunter.services import assembler
from autohunter.settings import Settings

RACINE = Path(__file__).resolve().parent.parent


@pytest.fixture
def settings(tmp_path) -> Settings:
    return Settings(_env_file=None, data_dir=tmp_path, config_dir=RACINE / "config",
                    knowledge_dir=RACINE / "knowledge", telegram_bot_token=None, anthropic_api_key=None,
                    imap_host=None, imap_user=None, imap_password=None)


@pytest.fixture
def services(settings):
    return assembler(settings, db_path=":memory:")
