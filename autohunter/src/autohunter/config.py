"""Critères et réglages : valeurs par défaut (YAML) + modifications faites depuis Telegram (base)."""

from __future__ import annotations

import copy
from pathlib import Path
from typing import Any

import yaml

from .db import Database

# Raccourcis compréhensibles pour /set (clé courte -> clé complète).
ALIAS: dict[str, str] = {
    "budget": "budget.max",
    "budget_max": "budget.max",
    "prix_max": "budget.max",
    "budget_ideal": "budget.ideal_max",
    "puissance_min": "puissance.min",
    "puissance_max": "puissance.max",
    "km": "kilometrage.max",
    "km_max": "kilometrage.max",
    "km_ideal": "kilometrage.ideal_max",
    "annee": "annee.min",
    "annee_min": "annee.min",
    "annee_ideale": "annee.ideal_min",
    "carburants": "carburants.acceptes",
    "carburant": "carburants.preferes",
    "boite": "boite.preferee",
    "auto": "boite.automatique_acceptee",
    "departements": "zone.departements_prioritaires",
    "national": "zone.nationale",
    "marques_exclues": "marques.exclues",
    "marques_preferees": "marques.preferees",
    "seuil": "notifications.seuil_immediat",
    "seuil_min": "notifications.seuil_minimum",
    "budget_ia": "ia.budget_mensuel_eur",
    "modele_ia": "ia.modele_analyse",
}

# Clés qu'on ne peut pas modifier depuis Telegram (aucune pour l'instant ; garde-fou futur).
VERROUILLEES: set[str] = set()


class ConfigError(ValueError):
    pass


def _flatten(d: dict[str, Any], prefix: str = "") -> dict[str, Any]:
    out: dict[str, Any] = {}
    for k, v in d.items():
        key = f"{prefix}{k}"
        if isinstance(v, dict):
            out.update(_flatten(v, key + "."))
        else:
            out[key] = v
    return out


def _set_path(d: dict[str, Any], dotted: str, value: Any) -> None:
    parts = dotted.split(".")
    cur = d
    for p in parts[:-1]:
        cur = cur.setdefault(p, {})
    cur[parts[-1]] = value


def _coerce(raw: str, modele: Any) -> Any:
    raw = raw.strip()
    if isinstance(modele, bool):
        v = raw.lower()
        if v in {"oui", "vrai", "true", "1", "on", "yes"}:
            return True
        if v in {"non", "faux", "false", "0", "off", "no"}:
            return False
        raise ConfigError("Valeur attendue : oui ou non.")
    if isinstance(modele, int):
        try:
            return int(raw.replace(" ", "").replace(" ", "").replace("€", "").replace("km", ""))
        except ValueError as e:
            raise ConfigError("Valeur attendue : un nombre entier.") from e
    if isinstance(modele, float):
        try:
            return float(raw.replace(",", ".").replace("€", ""))
        except ValueError as e:
            raise ConfigError("Valeur attendue : un nombre.") from e
    if isinstance(modele, list):
        if raw.lower() in {"aucun", "aucune", "vide", "-", "[]"}:
            return []
        items = [x.strip().lower() for x in raw.replace(";", ",").split(",") if x.strip()]
        if modele and all(isinstance(x, str) and x.isdigit() for x in modele):
            for x in items:
                if not (x.isdigit() or x in {"2a", "2b"}):
                    raise ConfigError(f"Département invalide : {x}")
        return items
    return raw.lower() if isinstance(modele, str) else raw


class Config:
    """Vue fusionnée des critères. Recharger avec `reload()` après une modification."""

    def __init__(self, defaults_path: Path, db: Database):
        self.defaults_path = defaults_path
        self.db = db
        with open(defaults_path, encoding="utf-8") as f:
            self.defaults: dict[str, Any] = yaml.safe_load(f)
        self._flat_defaults = _flatten(self.defaults)
        self.data: dict[str, Any] = {}
        self.reload()

    def reload(self) -> None:
        data = copy.deepcopy(self.defaults)
        for cle, valeur in self.db.reglages().items():
            if cle in self._flat_defaults:
                _set_path(data, cle, valeur)
        self.data = data

    def get(self, dotted: str, defaut: Any = None) -> Any:
        cur: Any = self.data
        for p in dotted.split("."):
            if not isinstance(cur, dict) or p not in cur:
                return defaut
            cur = cur[p]
        return cur

    def __getitem__(self, dotted: str) -> Any:
        v = self.get(dotted, KeyError)
        if v is KeyError:
            raise KeyError(dotted)
        return v

    def resoudre_cle(self, cle: str) -> str:
        cle = cle.strip().lower()
        cle = ALIAS.get(cle, cle)
        if cle not in self._flat_defaults:
            proches = [k for k in self._flat_defaults if cle.split(".")[-1] in k]
            msg = f"Réglage inconnu : {cle}."
            if proches:
                msg += " Vouliez-vous dire : " + ", ".join(sorted(proches)[:5]) + " ?"
            raise ConfigError(msg)
        if cle in VERROUILLEES:
            raise ConfigError(f"Le réglage {cle} ne peut pas être modifié depuis Telegram.")
        return cle

    def modifier(self, cle: str, brut: str) -> tuple[str, Any, Any]:
        """Valide et enregistre une modification. Retourne (clé, ancienne, nouvelle valeur)."""
        cle = self.resoudre_cle(cle)
        modele = self._flat_defaults[cle]
        valeur = _coerce(brut, modele)
        self._valider(cle, valeur)
        ancienne = self.get(cle)
        self.db.reglage_set(cle, valeur)
        self.reload()
        return cle, ancienne, valeur

    def reinitialiser(self, cle: str) -> tuple[str, Any]:
        cle = self.resoudre_cle(cle)
        self.db.reglage_reset(cle)
        self.reload()
        return cle, self.get(cle)

    def _valider(self, cle: str, valeur: Any) -> None:
        if isinstance(valeur, int | float) and not isinstance(valeur, bool) and valeur < 0:
            raise ConfigError("La valeur doit être positive.")
        if cle.startswith("ponderations.") and valeur > 100:
            raise ConfigError("Une pondération doit être comprise entre 0 et 100.")
        if cle.startswith("notifications.seuil") and not 0 <= valeur <= 100:
            raise ConfigError("Un seuil de note doit être compris entre 0 et 100.")
        if cle == "boite.preferee" and valeur not in {"manuelle", "automatique", "indifferent"}:
            raise ConfigError("Valeurs possibles : manuelle, automatique, indifferent.")
        if cle.startswith("carburants."):
            ok = {"essence", "diesel", "hybride", "electrique", "gpl", "e85"}
            mauvais = [v for v in valeur if v not in ok]
            if mauvais:
                raise ConfigError("Carburants possibles : " + ", ".join(sorted(ok)))
        if cle == "ia.modele_analyse" and not str(valeur).startswith("claude-"):
            raise ConfigError("Le modèle doit être un identifiant Claude (ex. claude-opus-5-5).")
        if cle == "ia.effort" and valeur not in {"low", "medium", "high"}:
            raise ConfigError("Effort possible : low, medium, high.")

    def modifications(self) -> dict[str, Any]:
        return {k: v for k, v in self.db.reglages().items() if k in self._flat_defaults}

    def a_plat(self) -> dict[str, Any]:
        return _flatten(self.data)
