"""Assemblage des composants (base, configuration, connaissances)."""

from __future__ import annotations

from dataclasses import dataclass

from .config import Config
from .db import Database
from .knowledge import BaseConnaissances
from .pipeline import Pipeline
from .settings import Settings


@dataclass
class Services:
    settings: Settings
    db: Database
    cfg: Config
    kb: BaseConnaissances
    pipeline: Pipeline


def assembler(settings: Settings, db_path: str | None = None) -> Services:
    db = Database(db_path or settings.db_path)
    cfg = Config(settings.config_dir / "defaults.yaml", db)
    kb = BaseConnaissances(settings.knowledge_dir)
    return Services(settings, db, cfg, kb, Pipeline(db, cfg, kb))
