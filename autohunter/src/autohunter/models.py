"""Modèles de données : annonce, faits qualifiés, résultat d'analyse."""

from __future__ import annotations

from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field


class Statut(StrEnum):
    """Nature d'une information. Toute donnée affichée porte l'un de ces statuts."""

    VERIFIE = "vérifié"  # source officielle ou fiche validée
    VENDEUR = "déclaré par le vendeur"  # présent dans l'annonce
    ESTIME = "estimé"  # calculé ou déduit par AutoHunter
    INCONNU = "inconnu"


class Fait(BaseModel):
    valeur: Any = None
    statut: Statut = Statut.INCONNU
    source: str | None = None
    note: str | None = None

    @property
    def connu(self) -> bool:
        return self.statut is not Statut.INCONNU and self.valeur is not None


class Annonce(BaseModel):
    """Une annonce telle que collectée. Les champs non trouvés restent à None."""

    plateforme: str = "inconnue"
    identifiant: str | None = None
    url: str | None = None
    titre: str | None = None
    description: str | None = None
    prix: int | None = None
    kilometrage: int | None = None
    annee: int | None = None
    marque: str | None = None
    modele: str | None = None
    version: str | None = None
    carburant: str | None = None
    boite: str | None = None
    puissance_ch: int | None = None
    type_vendeur: str | None = None  # "pro" | "particulier"
    nom_vendeur: str | None = None
    ville: str | None = None
    departement: str | None = None
    photos: list[str] = Field(default_factory=list)
    collecte_via: str = "inconnu"  # email | page | texte | test
    # Champ -> source de la valeur (ex. "annonce", "e-mail d'alerte", "page JSON-LD").
    provenance: dict[str, str] = Field(default_factory=dict)

    def texte_complet(self) -> str:
        return " \n".join(x for x in (self.titre, self.version, self.description) if x)


class Probleme(BaseModel):
    fiche_id: str
    fiche_nom: str
    probleme_id: str
    titre: str
    impact: str
    gravite: int
    description: str
    a_verifier: list[str] = Field(default_factory=list)
    questions_vendeur: list[str] = Field(default_factory=list)
    sources: list[dict[str, str]] = Field(default_factory=list)
    statut_validation: str = ""
    applicabilite: str = "certaine"  # certaine | probable | approximative
    veto_effectif: bool = False


class Identification(BaseModel):
    marque: Fait = Field(default_factory=Fait)
    modele: Fait = Field(default_factory=Fait)
    generation: Fait = Field(default_factory=Fait)
    motorisation: Fait = Field(default_factory=Fait)
    fiches: list[str] = Field(default_factory=list)  # fiches KB reconnues
    annee_hors_generations: bool = False


class Cote(BaseModel):
    mediane: int | None = None
    p25: int | None = None
    p75: int | None = None
    echantillon: int = 0
    niveau: str = "aucune"  # aucune | faible | moyenne | elevee
    segment: str = ""
    ecart_pct: float | None = None


class Analyse(BaseModel):
    annonce: Annonce
    identification: Identification
    problemes: list[Probleme] = Field(default_factory=list)
    cote: Cote = Field(default_factory=Cote)
    alertes: list[str] = Field(default_factory=list)  # indices suspects
    points_forts: list[str] = Field(default_factory=list)
    eliminatoire: list[str] = Field(default_factory=list)
    veto: bool = False
    sous_scores: dict[str, float | None] = Field(default_factory=dict)
    score: int = 0
    confiance: str = "faible"
    verdict: str = ""
    bonne_affaire: bool = False
    inconnues: list[str] = Field(default_factory=list)
    listing_id: int | None = None
    analyse_ia: dict[str, Any] | None = None
