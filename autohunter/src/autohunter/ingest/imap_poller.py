"""Lecture de la boîte e-mail dédiée (IMAP, lecture seule côté contenu)."""

from __future__ import annotations

import structlog
from imap_tools import AND, MailBox

from ..db import Database
from ..settings import Settings
from .email_parser import EmailAlerte, analyser_email, plateforme_expediteur

log = structlog.get_logger(__name__)


def relever(settings: Settings, db: Database, limite: int = 50) -> list[EmailAlerte]:
    """Récupère les e-mails d'alerte non encore traités. Bloquant : à appeler dans un thread."""
    if not settings.imap_configured:
        return []
    resultats: list[EmailAlerte] = []
    with MailBox(settings.imap_host, port=settings.imap_port).login(
        settings.imap_user, settings.imap_password.get_secret_value(), initial_folder=settings.imap_folder
    ) as box:
        # On lit sans marquer comme lu ; l'idempotence est assurée par la table emails_traites.
        for msg in box.fetch(AND(all=True), mark_seen=False, limit=limite, reverse=True, bulk=True):
            entete = msg.headers.get("message-id")
            mid = (entete[0] if entete else f"uid:{msg.uid}").strip()
            if db.email_deja_traite(mid):
                continue
            if not plateforme_expediteur(msg.from_ or ""):
                db.email_marquer(mid, 0)
                continue
            mail = analyser_email(EmailAlerte(message_id=mid, expediteur=msg.from_ or "", sujet=msg.subject or "",
                                              html=msg.html or None, texte=msg.text or None))
            if not mail.annonces:
                log.warning("email_sans_annonce", sujet=mail.sujet, expediteur=mail.expediteur)
            resultats.append(mail)
    return resultats
