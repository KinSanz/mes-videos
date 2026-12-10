"""Analyse approfondie par Claude, avec plafond budgétaire strict et suivi des coûts."""

from __future__ import annotations

import base64
import json
from dataclasses import dataclass
from typing import Any

import anthropic
import structlog
from pydantic import BaseModel, ValidationError

from .config import Config
from .db import Database
from .models import Analyse, Annonce
from .settings import Settings

log = structlog.get_logger(__name__)

# Tarifs publics en $ par million de jetons (entrée, sortie, lecture cache, écriture cache 5 min).
TARIFS: dict[str, tuple[float, float, float, float]] = {
    "claude-opus-5-5": (4.0, 20.0, 0.20, 5.0),
    "claude-sonnet-5-5": (2.0, 10.0, 0.10, 2.5),
    "claude-haiku-5-5": (0.10, 0.50, 0.01, 0.125),
}
MODELES_AVEC_REPLI = {"claude-opus-5-5", "claude-sonnet-5-5"}
JETONS_PAR_IMAGE = 1600  # majorant pour une image d'environ 1 000 px de côté

SYSTEME = """Tu es l'analyste automobile d'AutoHunter, assistant personnel d'achat de voiture d'occasion en France.

Règles absolues :
1. N'invente AUCUNE donnée. N'utilise que : les informations de l'annonce, les fiches de fiabilité
   fournies (avec leurs sources), la cote calculée sur des annonces réelles, et ce que montrent les photos.
2. Classe chaque affirmation :
   - "verifie" : établi par une source fournie (fiche sourcée, cote calculée, élément clairement visible
     sur une photo) ;
   - "declare_vendeur" : affirmé par l'annonce sans preuve ;
   - "estime" : ta déduction ou un calcul, en le présentant comme tel ;
   - "inconnu" : information importante absente.
3. Pas de chiffres de consommation, de performances ou de coûts d'entretien issus de ta mémoire :
   s'ils ne figurent pas dans l'annonce ou les fiches, classe-les dans "inconnu".
4. Photos : décris seulement ce qui est visible (chocs, rayures, différences de teinte, ajustements,
   voyants, compteur lisible, usure intérieure, pneus). Un défaut non visible n'est pas absent.
   Si le compteur est lisible, compare-le au kilométrage annoncé.
5. Priorité de l'acheteur : fiabilité mécanique, usage quotidien et autoroute occasionnelle.
6. Réponds en français, phrases courtes, sans formule de politesse.
"""

SCHEMA_ANALYSE = {
    "type": "object",
    "additionalProperties": False,
    "required": ["synthese", "verifie", "declare_vendeur", "estime", "inconnu", "photos", "risques",
                 "score_visuel", "kilometrage_compteur_lu"],
    "properties": {
        "synthese": {"type": "string", "description": "3 phrases maximum : verdict et raison principale."},
        "verifie": {"type": "array", "items": {"type": "string"}},
        "declare_vendeur": {"type": "array", "items": {"type": "string"}},
        "estime": {"type": "array", "items": {"type": "string"}},
        "inconnu": {"type": "array", "items": {"type": "string"}},
        "photos": {"type": "array", "items": {"type": "string"},
                   "description": "Constats visuels, avec le numéro de photo concerné."},
        "risques": {"type": "array", "items": {"type": "string"}},
        "score_visuel": {"type": ["number", "null"],
                         "description": "0 (très mauvais état visible) à 1 (aucun défaut visible). null sans photo."},
        "kilometrage_compteur_lu": {"type": ["integer", "null"]},
    },
}


class ResultatIA(BaseModel):
    synthese: str
    verifie: list[str]
    declare_vendeur: list[str]
    estime: list[str]
    inconnu: list[str]
    photos: list[str]
    risques: list[str]
    score_visuel: float | None
    kilometrage_compteur_lu: int | None


SCHEMA_EXTRACTION = {
    "type": "object",
    "additionalProperties": False,
    "required": ["titre", "prix", "kilometrage", "annee", "marque", "modele", "version", "carburant", "boite",
                 "puissance_ch", "type_vendeur", "nom_vendeur", "ville", "departement", "description"],
    "properties": {
        "titre": {"type": ["string", "null"]},
        "prix": {"type": ["integer", "null"]},
        "kilometrage": {"type": ["integer", "null"]},
        "annee": {"type": ["integer", "null"]},
        "marque": {"type": ["string", "null"]},
        "modele": {"type": ["string", "null"]},
        "version": {"type": ["string", "null"], "description": "Motorisation/finition telle qu'écrite."},
        "carburant": {"type": ["string", "null"], "enum": ["essence", "diesel", "hybride", "electrique", "gpl", "e85", None]},
        "boite": {"type": ["string", "null"], "enum": ["manuelle", "automatique", None]},
        "puissance_ch": {"type": ["integer", "null"]},
        "type_vendeur": {"type": ["string", "null"], "enum": ["pro", "particulier", None]},
        "nom_vendeur": {"type": ["string", "null"]},
        "ville": {"type": ["string", "null"]},
        "departement": {"type": ["string", "null"]},
        "description": {"type": ["string", "null"], "description": "Texte de description recopié."},
    },
}


class BudgetDepasse(Exception):
    pass


class IAIndisponible(Exception):
    pass


@dataclass
class Image:
    donnees: bytes
    media_type: str = "image/jpeg"


class AnalysteIA:
    def __init__(self, settings: Settings, cfg: Config, db: Database):
        self.settings, self.cfg, self.db = settings, cfg, db
        self._client: anthropic.AsyncAnthropic | None = None

    # ------------------------------------------------------------------ budget
    @property
    def modele(self) -> str:
        return self.cfg["ia.modele_analyse"]

    def tarif(self) -> tuple[float, float, float, float]:
        if self.modele not in TARIFS:
            raise IAIndisponible(f"Tarif inconnu pour {self.modele} : modèle refusé par sécurité budgétaire.")
        return TARIFS[self.modele]

    def budget_usd(self) -> float:
        return float(self.cfg["ia.budget_mensuel_eur"]) * float(self.cfg["ia.usd_par_eur"])

    def depense_usd(self) -> float:
        return self.db.ia_depense_mois()

    def estimer(self, texte: str, nb_images: int, max_tokens: int) -> float:
        entree, sortie, _, ecriture = self.tarif()
        jetons = len(texte) / 3 + len(SYSTEME) / 3 + nb_images * JETONS_PAR_IMAGE
        # Majorant : tout facturé au prix d'écriture du cache + sortie maximale.
        return (jetons * max(entree, ecriture) + max_tokens * sortie) / 1_000_000

    def verifier_budget(self, estimation: float) -> None:
        if self.depense_usd() + estimation > self.budget_usd():
            raise BudgetDepasse(
                f"Budget IA du mois atteint ({self.depense_usd():.2f} $ dépensés sur {self.budget_usd():.2f} $). "
                "L'analyse automatique continue sans IA."
            )

    def cout_reel(self, usage: Any) -> float:
        entree, sortie, lecture, ecriture = self.tarif()
        cache_lu = getattr(usage, "cache_read_input_tokens", 0) or 0
        cache_ecrit = getattr(usage, "cache_creation_input_tokens", 0) or 0
        return (usage.input_tokens * entree + usage.output_tokens * sortie
                + cache_lu * lecture + cache_ecrit * ecriture) / 1_000_000

    # ------------------------------------------------------------------ appel
    def client(self) -> anthropic.AsyncAnthropic:
        if not self.settings.ai_configured:
            raise IAIndisponible("Aucune clé API Anthropic configurée : analyse IA indisponible.")
        if self._client is None:
            self._client = anthropic.AsyncAnthropic(
                api_key=self.settings.anthropic_api_key.get_secret_value(), max_retries=2, timeout=180.0)
        return self._client

    async def _appeler(self, tache: str, contenu: list[dict], schema: dict, max_tokens: int,
                       nb_images: int) -> dict:
        texte = json.dumps(contenu, ensure_ascii=False, default=str)
        texte_sans_images = "".join(b.get("text", "") for b in contenu if b.get("type") == "text")
        self.verifier_budget(self.estimer(texte_sans_images if nb_images else texte, nb_images, max_tokens))
        params: dict[str, Any] = dict(
            model=self.modele,
            max_tokens=max_tokens,
            system=[{"type": "text", "text": SYSTEME, "cache_control": {"type": "ephemeral"}}],
            messages=[{"role": "user", "content": contenu}],
            output_config={"effort": self.cfg["ia.effort"], "format": {"type": "json_schema", "schema": schema}},
        )
        client = self.client()
        try:
            if self.modele in MODELES_AVEC_REPLI:
                # Repli automatique côté serveur si le modèle décline la requête.
                reponse = await client.beta.messages.create(
                    betas=["server-side-fallback-2026-07-01"], fallbacks="default", **params)
            else:
                reponse = await client.messages.create(**params)
        except anthropic.AuthenticationError as e:
            raise IAIndisponible("Clé API Anthropic refusée.") from e
        except anthropic.RateLimitError as e:
            raise IAIndisponible("Limite de débit de l'API atteinte, réessayez plus tard.") from e
        except anthropic.APIStatusError as e:
            raise IAIndisponible(f"Erreur de l'API Anthropic ({e.status_code}).") from e
        except anthropic.APIConnectionError as e:
            raise IAIndisponible("API Anthropic injoignable.") from e

        cout = self.cout_reel(reponse.usage)
        self.db.ia_enregistrer(tache, reponse.model, reponse.usage.input_tokens, reponse.usage.output_tokens,
                               getattr(reponse.usage, "cache_read_input_tokens", 0) or 0,
                               getattr(reponse.usage, "cache_creation_input_tokens", 0) or 0, cout)
        log.info("ia_appel", tache=tache, modele=reponse.model, cout_usd=round(cout, 4))
        if reponse.stop_reason == "refusal":
            raise IAIndisponible("Le modèle a décliné cette analyse.")
        if reponse.stop_reason == "max_tokens":
            raise IAIndisponible("Réponse IA tronquée (limite de longueur).")
        texte_rep = next((b.text for b in reponse.content if b.type == "text"), "")
        try:
            return json.loads(texte_rep)
        except json.JSONDecodeError as e:
            raise IAIndisponible("Réponse IA illisible.") from e

    # ------------------------------------------------------------------ tâches
    async def analyser(self, analyse: Analyse, images: list[Image] | None = None,
                       tache: str = "analyse_demande") -> dict:
        images = (images or [])[: int(self.cfg["ia.max_photos"])]
        a = analyse.annonce
        dossier = {
            "annonce": {k: v for k, v in a.model_dump().items()
                        if k not in ("photos", "provenance") and v not in (None, "", [])},
            "provenance_des_champs": a.provenance,
            "identification": analyse.identification.model_dump(),
            "fiches_fiabilite_applicables": [p.model_dump() for p in analyse.problemes],
            "cote_sur_annonces_reelles": analyse.cote.model_dump(),
            "indices_suspects_detectes": analyse.alertes,
            "note_deterministe": {"score": analyse.score, "sous_scores": analyse.sous_scores},
            "criteres_acheteur": {
                "budget": self.cfg["budget"], "puissance": self.cfg["puissance"],
                "kilometrage": self.cfg["kilometrage"], "carburants": self.cfg["carburants"],
                "boite": self.cfg["boite"],
            },
        }
        contenu: list[dict] = []
        for i, img in enumerate(images, start=1):
            contenu.append({"type": "text", "text": f"Photo {i} :"})
            contenu.append({"type": "image", "source": {"type": "base64", "media_type": img.media_type,
                                                        "data": base64.standard_b64encode(img.donnees).decode()}})
        contenu.append({"type": "text", "text": "Dossier de l'annonce (JSON) :\n"
                        + json.dumps(dossier, ensure_ascii=False, default=str)
                        + "\n\nProduis l'analyse approfondie selon le schéma."})
        brut = await self._appeler(tache, contenu, SCHEMA_ANALYSE, 6000, len(images))
        try:
            res = ResultatIA.model_validate(brut).model_dump()
        except ValidationError as e:
            raise IAIndisponible("Réponse IA non conforme au format attendu.") from e
        if res["score_visuel"] is not None:
            res["score_visuel"] = max(0.0, min(1.0, float(res["score_visuel"])))
        if not images:
            res["score_visuel"] = None
        res["modele"] = self.modele
        return res

    async def extraire(self, images: list[Image], texte: str | None) -> Annonce:
        """Lit une annonce à partir de captures d'écran et/ou d'un texte collé."""
        contenu: list[dict] = []
        for img in images[:4]:
            contenu.append({"type": "image", "source": {"type": "base64", "media_type": img.media_type,
                                                        "data": base64.standard_b64encode(img.donnees).decode()}})
        contenu.append({"type": "text", "text": (
            "Recopie les informations de cette annonce automobile. Mets null pour toute information "
            "absente ; ne déduis rien qui ne soit pas écrit." + (f"\n\nTexte fourni :\n{texte}" if texte else ""))})
        brut = await self._appeler("extraction", contenu, SCHEMA_EXTRACTION, 3000, len(images[:4]))
        champs = {k: v for k, v in brut.items() if v not in (None, "")}
        a = Annonce(**champs, collecte_via="captures" if images else "texte", plateforme="saisie manuelle")
        a.provenance = {k: "captures/texte transmis (lu par IA)" for k in champs}
        return a
