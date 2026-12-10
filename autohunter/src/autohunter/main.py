"""Point d'entrée : `autohunter` lance le bot ; `autohunter demo` analyse des annonces d'exemple."""

from __future__ import annotations

import sys

import structlog

from . import __version__
from .journal import configurer
from .services import assembler
from .settings import get_settings

log = structlog.get_logger(__name__)


def run() -> None:
    args = sys.argv[1:]
    settings = get_settings()
    configurer(settings.log_level, json=not (args and args[0] == "demo"))
    if args and args[0] == "demo":
        from .demo import main as demo

        demo()
        return
    if args and args[0] == "verifier-kb":
        from .knowledge import BaseConnaissances

        kb = BaseConnaissances(settings.knowledge_dir)
        print(f"{len(kb.fiches)} fiches valides.")
        return
    if settings.telegram_bot_token is None:
        log.error("configuration_incomplete", manque="TELEGRAM_BOT_TOKEN")
        raise SystemExit(2)

    from .bot import AutoHunterBot

    s = assembler(settings)
    bot = AutoHunterBot(settings, s.db, s.cfg, s.kb)
    app = bot.construire()
    log.info("demarrage", version=__version__, imap=settings.imap_configured, ia=settings.ai_configured,
             fiches=len(s.kb.fiches))
    app.run_polling(drop_pending_updates=False, allowed_updates=["message", "callback_query"])


if __name__ == "__main__":
    run()
