"""Base de connaissances : référentiel des modèles et fiches de fiabilité sourcées."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

from .extract import normaliser
from .models import Annonce, Fait, Identification, Probleme, Statut

IMPACTS = ("veto", "vigilance_forte", "vigilance", "info")


class KnowledgeError(ValueError):
    pass


@dataclass
class Fiche:
    id: str
    type: str
    nom: str
    marques: list[str]
    motifs: list[re.Pattern[str]]
    carburant: str | None
    problemes: list[dict[str, Any]]
    statut_validation: str
    annees_vehicule: tuple[int, int] | None = None
    puissance_max_probable_ch: int | None = None
    brut: dict[str, Any] = field(default_factory=dict)


@dataclass
class Generation:
    nom: str
    de: int
    a: int


class BaseConnaissances:
    def __init__(self, dossier: Path):
        self.dossier = dossier
        self.fiches: list[Fiche] = []
        self.marques: dict[str, list[str]] = {}
        self.modeles: dict[str, dict[str, list[Generation]]] = {}
        self.charger()

    # ------------------------------------------------------------------ chargement
    def charger(self) -> None:
        with open(self.dossier / "fiabilite.yaml", encoding="utf-8") as f:
            fiab = yaml.safe_load(f)
        with open(self.dossier / "modeles.yaml", encoding="utf-8") as f:
            mod = yaml.safe_load(f)
        self.fiches = [self._fiche(d) for d in fiab.get("fiches", [])]
        self.marques = {k: [normaliser(a) for a in v["alias"]] for k, v in mod["marques"].items()}
        self.modeles = {
            marque: {nom: [Generation(**g) for g in gens] for nom, gens in modeles.items()}
            for marque, modeles in mod.get("modeles", {}).items()
        }

    @staticmethod
    def _fiche(d: dict[str, Any]) -> Fiche:
        for p in d.get("problemes", []):
            if p.get("impact") not in IMPACTS:
                raise KnowledgeError(f"{d['id']}/{p.get('id')} : impact invalide")
            if not p.get("sources"):
                raise KnowledgeError(f"{d['id']}/{p.get('id')} : aucune source (interdit)")
            for s in p["sources"]:
                if not s.get("url", "").startswith("http"):
                    raise KnowledgeError(f"{d['id']}/{p.get('id')} : source sans URL")
        av = d.get("annees_vehicule")
        return Fiche(
            id=d["id"],
            type=d["type"],
            nom=d["nom"],
            marques=d.get("marques", []),
            motifs=[re.compile(m) for m in d.get("motifs", [])],
            carburant=d.get("carburant"),
            problemes=d.get("problemes", []),
            statut_validation=d.get("statut_validation", "non_valide"),
            annees_vehicule=(av["de"], av["a"]) if av else None,
            puissance_max_probable_ch=d.get("puissance_max_probable_ch"),
            brut=d,
        )

    def fiche(self, fiche_id: str) -> Fiche | None:
        return next((f for f in self.fiches if f.id == fiche_id), None)

    # ------------------------------------------------------------------ identification
    def identifier(self, annonce: Annonce) -> Identification:
        texte = normaliser(annonce.texte_complet())
        ident = Identification()

        marque = annonce.marque and normaliser(annonce.marque)
        if marque and marque in self.marques:
            ident.marque = Fait(valeur=marque, statut=Statut.VENDEUR, source="annonce")
        else:
            for cle, alias in self.marques.items():
                if any(re.search(rf"(?<![a-z]){re.escape(a)}(?![a-z])", texte) for a in alias):
                    ident.marque = Fait(valeur=cle, statut=Statut.VENDEUR, source="texte de l'annonce")
                    break
        marque = ident.marque.valeur

        if marque and marque in self.modeles:
            candidats = sorted(self.modeles[marque].keys(), key=len, reverse=True)
            source = normaliser(annonce.modele or "") + " " + texte
            for nom in candidats:
                motif = r"\s*".join(re.escape(c) for c in nom.replace(" ", ""))
                if re.search(rf"(?<![a-z0-9]){motif}(?![0-9])", source):
                    ident.modele = Fait(valeur=nom, statut=Statut.VENDEUR, source="texte de l'annonce")
                    break
        elif annonce.modele:
            ident.modele = Fait(valeur=normaliser(annonce.modele), statut=Statut.VENDEUR, source="annonce")

        if ident.modele.connu and annonce.annee and marque in self.modeles:
            gens = [g for g in self.modeles[marque].get(ident.modele.valeur, [])
                    if g.de <= annonce.annee <= g.a]
            if len(gens) == 1:
                ident.generation = Fait(valeur=gens[0].nom, statut=Statut.ESTIME,
                                        source="référentiel AutoHunter (année)",
                                        note="déduite de l'année ; à confirmer")
            elif len(gens) > 1:
                ident.generation = Fait(valeur=" ou ".join(g.nom for g in gens), statut=Statut.ESTIME,
                                        source="référentiel AutoHunter (année)",
                                        note="année de transition entre deux générations")
            elif self.modeles[marque].get(ident.modele.valeur):
                ident.annee_hors_generations = True

        moteur = self._libelle_moteur(texte)
        fiches = self.fiches_applicables(annonce, marque)
        moteurs_kb = [f for f in fiches if f.type == "moteur"]
        if moteurs_kb:
            ident.motorisation = Fait(valeur=moteurs_kb[0].nom, statut=Statut.ESTIME,
                                      source="base de connaissances AutoHunter",
                                      note=f"reconnu d'après : « {moteur} »" if moteur else None)
        elif moteur:
            ident.motorisation = Fait(valeur=moteur, statut=Statut.VENDEUR, source="texte de l'annonce")
        ident.fiches = [f.id for f in fiches]
        return ident

    @staticmethod
    def _libelle_moteur(texte: str) -> str | None:
        m = re.search(
            r"\b(\d[.,]\d)\s*(?:l\s*)?([a-z][a-z\- ]{1,14}?)\s*(?:s&s\s*)?(\d{2,3})?\b(?=\s|$|,|\))",
            texte,
        )
        if not m:
            return None
        libelle = " ".join(x for x in (m.group(1).replace(",", "."), m.group(2).strip(), m.group(3)) if x)
        return libelle if len(libelle) > 4 else None

    def fiches_applicables(self, annonce: Annonce, marque: str | None) -> list[Fiche]:
        texte = normaliser(annonce.texte_complet())
        out = []
        for f in self.fiches:
            if marque and f.marques and marque not in f.marques:
                continue
            if not marque and f.marques:
                # sans marque identifiée, on n'applique une fiche que si un motif très spécifique matche
                pass
            if f.carburant and annonce.carburant and annonce.carburant != f.carburant:
                continue
            if f.annees_vehicule and annonce.annee and not (
                f.annees_vehicule[0] <= annonce.annee <= f.annees_vehicule[1]
            ):
                continue
            if any(m.search(texte) for m in f.motifs):
                out.append(f)
        return out

    # ------------------------------------------------------------------ problèmes
    def problemes(self, annonce: Annonce, ident: Identification, veto_desactives: list[str],
                  veto_ajoutes: list[str], utiliser_non_valides: bool) -> list[Probleme]:
        out: list[Probleme] = []
        for fid in ident.fiches:
            f = self.fiche(fid)
            if f is None:
                continue
            if not utiliser_non_valides and f.statut_validation != "valide":
                continue
            for p in f.problemes:
                prod = p.get("production") or {}
                applic = "certaine"
                if annonce.annee is None:
                    applic = "approximative"
                else:
                    de, a = prod.get("de", 1900), prod.get("a", 2100)
                    # L'année de mise en circulation peut suivre d'un an l'année de production.
                    if not (de <= annonce.annee <= a + 1):
                        continue
                    if annonce.annee in (de, a + 1):
                        applic = "approximative"
                if f.puissance_max_probable_ch:
                    # Ex. DSG7 : sèche (DQ200) sur les moteurs modestes, humide sur les puissants.
                    if annonce.puissance_ch and annonce.puissance_ch > f.puissance_max_probable_ch:
                        applic = "peu_probable"
                    elif applic == "certaine":
                        applic = "probable"
                impact = p["impact"]
                if impact == "vigilance_forte" and (f.id in veto_ajoutes or f"{f.id}/{p['id']}" in veto_ajoutes):
                    impact = "veto"
                veto = impact == "veto" and applic != "peu_probable" and f.id not in veto_desactives \
                    and f"{f.id}/{p['id']}" not in veto_desactives
                out.append(Probleme(
                    fiche_id=f.id, fiche_nom=f.nom, probleme_id=p["id"], titre=p["titre"],
                    impact=impact, gravite=int(p.get("gravite", 3)), description=p.get("description", "").strip(),
                    a_verifier=p.get("a_verifier", []), questions_vendeur=p.get("questions_vendeur", []),
                    sources=p.get("sources", []), statut_validation=f.statut_validation,
                    applicabilite=applic, veto_effectif=veto,
                ))
        return out
