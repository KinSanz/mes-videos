"""Signes de vie : fichier de battement (healthcheck Docker) et ping de surveillance externe."""

from __future__ import annotations

import time

import httpx
import structlog

from .settings import Settings

log = structlog.get_logger(__name__)


def fichier_battement(settings: Settings):
    return settings.data_dir / "heartbeat"


async def battement(settings: Settings) -> None:
    f = fichier_battement(settings)
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(str(int(time.time())))
    if settings.healthcheck_url:
        try:
            async with httpx.AsyncClient(timeout=10) as c:
                await c.get(settings.healthcheck_url)
        except httpx.HTTPError:
            log.warning("ping_surveillance_echec")


def verifier(max_age_s: int = 900) -> int:
    """Point d'entrée du healthcheck Docker : code 0 si le service a battu récemment."""
    from .settings import get_settings

    f = fichier_battement(get_settings())
    try:
        age = time.time() - int(f.read_text().strip())
    except (OSError, ValueError):
        return 1
    return 0 if age < max_age_s else 1


if __name__ == "__main__":
    raise SystemExit(verifier())
