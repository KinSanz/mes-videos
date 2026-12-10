"""Cote de marché à partir des annonces réellement collectées (aucune cote externe inventée)."""

from __future__ import annotations

import statistics
from datetime import UTC, datetime, timedelta

from .db import Database
from .models import Annonce, Cote, Identification

FENETRE_JOURS = 180


def _quantile(valeurs: list[int], q: float) -> int:
    valeurs = sorted(valeurs)
    if len(valeurs) == 1:
        return valeurs[0]
    pos = (len(valeurs) - 1) * q
    bas = int(pos)
    haut = min(bas + 1, len(valeurs) - 1)
    return round(valeurs[bas] + (valeurs[haut] - valeurs[bas]) * (pos - bas))


def niveau(n: int) -> str:
    if n >= 15:
        return "elevee"
    if n >= 6:
        return "moyenne"
    if n >= 3:
        return "faible"
    return "aucune"


def coter(db: Database, annonce: Annonce, ident: Identification, exclure_id: int | None = None) -> Cote:
    """Médiane des prix d'annonces comparables, du segment le plus précis au plus large."""
    marque, modele = ident.marque.valeur, ident.modele.valeur
    if not (marque and modele and annonce.annee):
        return Cote(segment="données insuffisantes (marque, modèle ou année inconnus)")
    depuis = (datetime.now(UTC) - timedelta(days=FENETRE_JOURS)).isoformat()
    base = (
        "SELECT prix, kilometrage FROM listings WHERE test=0 AND doublon_de IS NULL AND prix IS NOT NULL "
        "AND marque=? AND modele=? AND derniere_vue>=? AND id != ? "
    )
    params: list = [marque, modele, depuis, exclure_id or -1]
    essais: list[tuple[str, str, list]] = []
    km = annonce.kilometrage
    if annonce.carburant and km is not None:
        essais.append((
            f"{marque} {modele} {annonce.carburant}, {annonce.annee - 1}–{annonce.annee + 1}, ±30 000 km",
            "AND carburant=? AND annee BETWEEN ? AND ? AND kilometrage BETWEEN ? AND ?",
            [annonce.carburant, annonce.annee - 1, annonce.annee + 1, km - 30000, km + 30000],
        ))
    if annonce.carburant:
        essais.append((
            f"{marque} {modele} {annonce.carburant}, {annonce.annee - 2}–{annonce.annee + 2}",
            "AND carburant=? AND annee BETWEEN ? AND ?",
            [annonce.carburant, annonce.annee - 2, annonce.annee + 2],
        ))
    essais.append((
        f"{marque} {modele}, {annonce.annee - 2}–{annonce.annee + 2} (tous carburants)",
        "AND annee BETWEEN ? AND ?",
        [annonce.annee - 2, annonce.annee + 2],
    ))
    meilleur = Cote(segment=essais[-1][0])
    for libelle, clause, extra in essais:
        rows = db.query(base + clause, tuple(params + extra))
        prix = [r["prix"] for r in rows]
        if len(prix) >= 3:
            cote = Cote(
                mediane=round(statistics.median(prix)),
                p25=_quantile(prix, 0.25),
                p75=_quantile(prix, 0.75),
                echantillon=len(prix),
                niveau=niveau(len(prix)),
                segment=libelle,
            )
            if annonce.prix and cote.mediane:
                cote.ecart_pct = round((annonce.prix - cote.mediane) / cote.mediane * 100, 1)
            return cote
        meilleur = Cote(segment=libelle, echantillon=len(prix))
    return meilleur


def empreinte(annonce: Annonce, ident: Identification) -> str | None:
    """Empreinte approximative d'un véhicule pour repérer une même voiture sur plusieurs sites."""
    # Le département est exigé : sans lui, deux voitures différentes aux km proches se confondraient.
    if not (ident.marque.valeur and ident.modele.valeur and annonce.annee and annonce.kilometrage
            and annonce.departement):
        return None
    km = annonce.kilometrage // 2000
    return (f"{ident.marque.valeur}|{ident.modele.valeur}|{annonce.annee}|{km}|{annonce.carburant or '?'}"
            f"|{annonce.departement}")
