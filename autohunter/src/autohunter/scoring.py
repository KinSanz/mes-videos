"""Notation sur 100, veto mécanique, éliminatoires, indices suspects et niveau de confiance."""

from __future__ import annotations

import re
from datetime import date

from .config import Config
from .extract import normaliser
from .models import Analyse, Annonce, Cote, Identification, Probleme

MOTS_SUSPECTS = {
    r"\bexport\b": "mention « export »",
    r"\bmarchand\b": "vente « pour marchand »",
    r"\bsans ct\b|\bsans controle technique\b": "vendu sans contrôle technique",
    r"\ben l'?etat\b": "vendu « en l'état »",
    r"\bmoteur (?:hs|casse)\b|\bboite (?:hs|cassee)\b": "panne déclarée moteur/boîte",
    r"\bvoyant\b": "voyant mentionné dans l'annonce",
    r"\bmandat ?cash\b|\bwestern union\b|\bvirement (?:avant|a l'avance)\b|\bacompte\b": "demande de paiement à distance",
    r"\bsinistre\b|\bvge\b|\bvei\b|\bepave\b|\bvrade\b": "véhicule sinistré / procédure VGE",
    r"\bimport\w*\b": "véhicule importé (historique à vérifier)",
    r"\bjoint de culasse\b|\bfume\b|\bfumee\b": "symptôme moteur mentionné",
}


def _lin(x: float, x0: float, y0: float, x1: float, y1: float) -> float:
    if x1 == x0:
        return y1
    t = max(0.0, min(1.0, (x - x0) / (x1 - x0)))
    return y0 + (y1 - y0) * t


def score_fiabilite(problemes: list[Probleme], ident: Identification) -> tuple[float | None, str]:
    if not ident.motorisation.connu:
        return None, "motorisation non identifiée"
    actifs = [p for p in problemes if p.applicabilite != "peu_probable"]
    if any(p.veto_effectif for p in actifs):
        return 0.0, "veto"
    if not actifs:
        # Absence de problème connu dans NOTRE base ≠ fiabilité prouvée : note prudente.
        return (0.75 if ident.fiches or ident.motorisation.source else 0.6), "aucun problème connu dans la base"
    pire = min({"veto": 0.0, "vigilance_forte": 0.3, "vigilance": 0.55, "info": 0.7}[p.impact] for p in actifs)
    return pire, "problèmes connus"


def score_prix(annonce: Annonce, cote: Cote, cfg: Config) -> float | None:
    if annonce.prix is None:
        return None
    budget = _lin(annonce.prix, cfg["budget.ideal_max"], 1.0, cfg["budget.max"], 0.5)
    if annonce.prix < cfg["budget.ideal_min"]:
        budget = 0.9
    if cote.mediane and cote.niveau != "aucune":
        ratio = annonce.prix / cote.mediane
        marche = _lin(ratio, 0.85, 1.0, 1.15, 0.1)
        poids = {"faible": 0.4, "moyenne": 0.7, "elevee": 0.85}[cote.niveau]
        return round(marche * poids + budget * (1 - poids), 3)
    return round(budget * 0.8, 3)


def score_km_age(annonce: Annonce, cfg: Config) -> float | None:
    parts = []
    if annonce.kilometrage is not None:
        km = annonce.kilometrage
        if km <= 100_000:
            parts.append(1.0)
        elif km <= cfg["kilometrage.ideal_max"]:
            parts.append(_lin(km, 100_000, 1.0, cfg["kilometrage.ideal_max"], 0.55))
        else:
            parts.append(_lin(km, cfg["kilometrage.ideal_max"], 0.55, cfg["kilometrage.max"], 0.1))
    if annonce.annee is not None:
        a = annonce.annee
        ideal = cfg["annee.ideal_min"]
        if a >= ideal:
            parts.append(_lin(a, ideal, 0.7, ideal + 4, 1.0))
        else:
            parts.append(_lin(a, cfg["annee.min"], 0.2, ideal, 0.6))
    return round(sum(parts) / len(parts), 3) if parts else None


def score_profil(annonce: Annonce, problemes: list[Probleme], cfg: Config) -> float | None:
    parts = []
    if annonce.puissance_ch:
        p, pmin, pmax = annonce.puissance_ch, cfg["puissance.min"], cfg["puissance.max"]
        if pmin <= p <= pmax:
            parts.append(1.0)
        elif p < pmin:
            parts.append(_lin(p, pmin - 30, 0.2, pmin, 0.8))
        else:
            parts.append(_lin(p, pmax, 0.8, pmax + 60, 0.3))
    if annonce.carburant:
        if annonce.carburant in cfg["carburants.preferes"]:
            parts.append(1.0)
        elif annonce.carburant in cfg["carburants.acceptes"]:
            # Diesel accepté seulement si la motorisation est fiable.
            fragile = any(p.impact in ("veto", "vigilance_forte") for p in problemes)
            parts.append(0.4 if fragile else 0.7)
        else:
            parts.append(0.0)
    if annonce.boite:
        pref = cfg["boite.preferee"]
        parts.append(1.0 if pref == "indifferent" or annonce.boite == pref else 0.6)
    if annonce.departement:
        parts.append(1.0 if annonce.departement in cfg["zone.departements_prioritaires"] else 0.75)
    return round(sum(parts) / len(parts), 3) if parts else None


def score_annonce(annonce: Annonce) -> float:
    t = normaliser(annonce.texte_complet())
    s = 0.3
    champs = [annonce.prix, annonce.kilometrage, annonce.annee, annonce.carburant, annonce.boite,
              annonce.puissance_ch]
    s += 0.3 * sum(c is not None for c in champs) / len(champs)
    if re.search(r"garantie", t):
        s += 0.15
    if re.search(r"carnet|factures?|entretien (?:a jour|complet|suivi)|historique", t):
        s += 0.15
    if re.search(r"histovec|non gage|controle technique ok|ct ok|ct vierge", t):
        s += 0.1
    return min(1.0, round(s, 3))


def indices_suspects(annonce: Annonce, cote: Cote, ident: Identification) -> list[str]:
    t = normaliser(annonce.texte_complet())
    out = [lib for motif, lib in MOTS_SUSPECTS.items() if re.search(motif, t)]
    if cote.mediane and cote.niveau in ("moyenne", "elevee") and annonce.prix:
        if annonce.prix < 0.7 * cote.mediane:
            out.append(f"prix très inférieur aux comparables ({annonce.prix} € vs médiane {cote.mediane} €)")
    if annonce.kilometrage is not None and annonce.annee:
        age = max(1, date.today().year - annonce.annee)
        km_an = annonce.kilometrage / age
        if km_an > 35_000:
            out.append(f"kilométrage annuel élevé (≈ {round(km_an, -2):.0f} km/an)")
        elif km_an < 3_000 and age >= 4:
            out.append(f"kilométrage annuel très faible (≈ {round(km_an, -2):.0f} km/an) : à justifier")
    if ident.annee_hors_generations:
        out.append("année incompatible avec les générations connues de ce modèle : à vérifier")
    return out


def noter(analyse: Analyse, cfg: Config) -> Analyse:
    a = analyse.annonce
    ident = analyse.identification

    # --- éliminatoires -------------------------------------------------------------------
    elim: list[str] = []
    if a.prix is not None and a.prix > cfg["budget.max"]:
        elim.append(f"prix {a.prix} € supérieur au budget maximal ({cfg['budget.max']} €)")
    if cfg["vendeur.pro_obligatoire"] and a.type_vendeur == "particulier":
        elim.append("vendeur particulier (professionnel obligatoire)")
    if ident.marque.valeur and ident.marque.valeur in cfg["marques.exclues"]:
        elim.append(f"marque exclue : {ident.marque.valeur}")
    if a.carburant and a.carburant not in cfg["carburants.acceptes"]:
        elim.append(f"carburant non accepté : {a.carburant}")
    if a.boite == "automatique" and not cfg["boite.automatique_acceptee"]:
        elim.append("boîte automatique non acceptée")
    if a.kilometrage is not None and a.kilometrage > cfg["kilometrage.max"]:
        elim.append(f"kilométrage {a.kilometrage} km supérieur au maximum ({cfg['kilometrage.max']} km)")
    if a.annee is not None and a.annee < cfg["annee.min"]:
        elim.append(f"année {a.annee} antérieure au minimum ({cfg['annee.min']})")
    if a.departement and not cfg["zone.nationale"] and a.departement not in cfg["zone.departements_prioritaires"]:
        elim.append(f"hors zone (département {a.departement})")
    analyse.eliminatoire = elim

    vetos = [p for p in analyse.problemes if p.veto_effectif]
    analyse.veto = bool(vetos)

    # --- sous-scores ---------------------------------------------------------------------
    fiab, _ = score_fiabilite(analyse.problemes, ident)
    sous = {
        "fiabilite": fiab,
        "prix": score_prix(a, analyse.cote, cfg),
        "km_age": score_km_age(a, cfg),
        "profil": score_profil(a, analyse.problemes, cfg),
        "visuel": (analyse.analyse_ia or {}).get("score_visuel"),
        "annonce": score_annonce(a),
    }
    analyse.sous_scores = sous
    poids = cfg["ponderations"]
    total_poids = sum(poids[k] for k, v in sous.items() if v is not None)
    brut = sum(poids[k] * v for k, v in sous.items() if v is not None)
    score = round(100 * brut / total_poids) if total_poids else 0
    # Fiabilité inconnue : on plafonne (priorité absolue à la fiabilité).
    if fiab is None:
        score = min(score, 75)

    analyse.alertes = indices_suspects(a, analyse.cote, ident)
    score -= min(30, 8 * len(analyse.alertes))
    if analyse.veto or elim:
        score = min(score, 15)
    analyse.score = max(0, min(100, score))

    # --- confiance -----------------------------------------------------------------------
    cles = [a.prix, a.kilometrage, a.annee, a.carburant, a.boite, a.puissance_ch, a.type_vendeur]
    completude = sum(c is not None for c in cles) / len(cles)
    points = completude * 2
    points += 1 if ident.motorisation.connu else 0
    points += {"aucune": 0, "faible": 0.3, "moyenne": 0.7, "elevee": 1}[analyse.cote.niveau]
    analyse.confiance = "élevée" if points >= 3.3 else "moyenne" if points >= 2.2 else "faible"

    # --- inconnues -----------------------------------------------------------------------
    noms = {"prix": a.prix, "kilométrage": a.kilometrage, "année": a.annee, "carburant": a.carburant,
            "boîte": a.boite, "puissance": a.puissance_ch, "type de vendeur": a.type_vendeur,
            "motorisation exacte": ident.motorisation.valeur}
    analyse.inconnues = [k for k, v in noms.items() if v is None]
    analyse.inconnues += ["historique d'entretien (factures)", "nombre de propriétaires (HistoVec)"]

    # --- verdict -------------------------------------------------------------------------
    analyse.bonne_affaire = bool(
        analyse.cote.ecart_pct is not None and analyse.cote.ecart_pct <= -8
        and analyse.cote.niveau in ("moyenne", "elevee") and not analyse.alertes
    )
    if elim:
        analyse.verdict = "ÉCARTÉE"
    elif analyse.veto:
        analyse.verdict = "VETO MÉCANIQUE"
    elif analyse.score >= 80:
        analyse.verdict = "EXCELLENTE OPPORTUNITÉ"
    elif analyse.score >= cfg["notifications.seuil_immediat"]:
        analyse.verdict = "TRÈS INTÉRESSANTE"
    elif analyse.score >= cfg["notifications.seuil_minimum"]:
        analyse.verdict = "À ÉTUDIER"
    else:
        analyse.verdict = "PEU INTÉRESSANTE"

    # --- points forts (uniquement factuels) ----------------------------------------------
    pf = []
    if a.kilometrage is not None and a.annee:
        age = max(1, date.today().year - a.annee)
        km_an = a.kilometrage / age
        if 5_000 <= km_an <= 20_000:
            pf.append(f"kilométrage cohérent avec l'âge (≈ {round(km_an, -2):.0f} km/an, calcul)")
    if a.boite == cfg["boite.preferee"]:
        pf.append(f"boîte {a.boite} (préférence)")
    if a.carburant in cfg["carburants.preferes"]:
        pf.append(f"motorisation {a.carburant} (préférence)")
    if a.puissance_ch and cfg["puissance.min"] <= a.puissance_ch <= cfg["puissance.max"]:
        pf.append(f"{a.puissance_ch} ch, dans votre plage")
    if analyse.cote.ecart_pct is not None and analyse.cote.ecart_pct < 0:
        pf.append(f"prix {abs(analyse.cote.ecart_pct):.0f} % sous la médiane des comparables")
    if a.departement and a.departement in cfg["zone.departements_prioritaires"]:
        pf.append(f"proche de vous (département {a.departement})")
    t = normaliser(a.texte_complet())
    if re.search(r"garantie", t):
        pf.append("garantie mentionnée par le vendeur")
    analyse.points_forts = pf
    return analyse
