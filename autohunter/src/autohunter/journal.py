"""Journalisation structurée (JSON en production) avec masquage des secrets."""

from __future__ import annotations

import logging
import re
import sys
from collections import deque

import structlog

_SECRETS = re.compile(r"(bot\d+:[A-Za-z0-9_-]{20,}|sk-ant-[A-Za-z0-9_-]+)")


def _masquer(_, __, event_dict):
    for k, v in list(event_dict.items()):
        if isinstance(v, str):
            event_dict[k] = _SECRETS.sub("***", v)
    return event_dict


# Derniers avertissements et erreurs, consultables depuis Telegram (/diagnostic).
RECENTS: deque[str] = deque(maxlen=40)


def _memoriser(_, niveau, event_dict):
    if niveau in ("warning", "error", "critical", "exception"):
        details = {k: v for k, v in event_dict.items() if k not in ("event", "timestamp", "level")}
        RECENTS.append(f"{event_dict.get('timestamp', '')[:19]} {niveau.upper()} {event_dict.get('event')} {details}")
    return event_dict


def configurer(niveau: str = "INFO", json: bool = True) -> None:
    logging.basicConfig(stream=sys.stdout, level=niveau, format="%(message)s")
    # httpx journalise les URL de l'API Telegram, qui contiennent le jeton : on le fait taire.
    logging.getLogger("httpx").setLevel(logging.WARNING)
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.format_exc_info,
            _masquer,
            _memoriser,
            structlog.processors.JSONRenderer() if json else structlog.dev.ConsoleRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(logging.getLevelName(niveau)),
        logger_factory=structlog.PrintLoggerFactory(),
    )
