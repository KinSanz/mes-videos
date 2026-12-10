"""Extraction déterministe des caractéristiques d'une annonce à partir de son texte.

Principe : on ne remplit un champ que si le texte le dit explicitement. Sinon il reste vide
(et sera affiché comme "inconnu"). Toutes les valeurs extraites ont le statut "déclaré par le vendeur".
"""

from __future__ import annotations

import re
import unicodedata
from datetime import date

from .models import Annonce

NBSP = "   "


def sans_accents(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))


def normaliser(s: str) -> str:
    s = sans_accents(s).lower()
    for c in NBSP:
        s = s.replace(c, " ")
    return re.sub(r"[ \t]+", " ", s)


_NOMBRE = r"(\d{1,3}(?:[ .]\d{3})+|\d+)"


def _entier(s: str) -> int:
    return int(re.sub(r"[ .]", "", s))


def extraire_prix(t: str) -> int | None:
    candidats = []
    for m in re.finditer(_NOMBRE + r"\s*(?:€|eur\b|euros?\b)", t):
        v = _entier(m.group(1))
        if 300 <= v <= 200_000:
            candidats.append(v)
    for m in re.finditer(r"prix\s*:?\s*" + _NOMBRE, t):
        v = _entier(m.group(1))
        if 300 <= v <= 200_000:
            candidats.append(v)
    return candidats[0] if candidats else None


def extraire_km(t: str) -> int | None:
    for m in re.finditer(_NOMBRE + r"\s*(?:km|kms|kilometres?)\b", t):
        v = _entier(m.group(1))
        if 0 <= v <= 600_000:
            return v
    m = re.search(r"kilometrage\s*:?\s*" + _NOMBRE, t)
    if m:
        v = _entier(m.group(1))
        if v <= 600_000:
            return v
    return None


def extraire_annee(t: str) -> int | None:
    annee_max = date.today().year + 1
    m = re.search(
        r"(?:annee(?: modele)?|mise en circulation|mec|1ere immatriculation|immatricul\w*)\s*:?\s*"
        r"(?:\d{1,2}[/.-])?(?:\d{1,2}[/.-])?((?:19|20)\d{2})",
        t,
    )
    if m:
        return int(m.group(1))
    m = re.search(r"\b\d{2}[/.-]((?:19|20)\d{2})\b", t)
    if m and 1990 <= int(m.group(1)) <= annee_max:
        return int(m.group(1))
    for m in re.finditer(r"(?<![\d.,])((?:19|20)\d{2})(?!\d|[.,]\d|\s*(?:€|km|eur|cm3|cc))", t):
        v = int(m.group(1))
        if 1990 <= v <= annee_max:
            return v
    return None


def extraire_puissance(t: str) -> int | None:
    m = re.search(r"(\d{2,3})\s*(?:ch|cv din|chevaux|hp)\b", t)
    if m:
        v = int(m.group(1))
        if 40 <= v <= 700:
            return v
    m = re.search(r"puissance(?: din)?\s*:?\s*(\d{2,3})", t)
    if m and 40 <= int(m.group(1)) <= 700:
        return int(m.group(1))
    return None


CARBURANTS = [
    ("hybride", r"\bhybride?\b|\bhybrid\b|\bhev\b|\bphev\b|e-tech"),
    ("electrique", r"\belectrique\b|\b100 ?% electrique\b"),
    ("gpl", r"\bgpl\b"),
    ("e85", r"\be85\b|bioethanol|flexfuel"),
    ("diesel", r"\bdiesel\b|\bgazole\b|\bhdi\b|\bblue ?hdi\b|\bdci\b|\btdi\b|\bcrdi\b|\bd-4d\b|\bmultijet\b|\btdci\b|\becoblue\b|\bcdti\b|\bskyactiv-d\b|\b\d{3}d\b"),
    ("essence", r"\bessence\b|\bsans plomb\b|\btsi\b|\btfsi\b|\bpuretech\b|\bvti\b|\bthp\b|\btce\b|\becoboost\b|\bvvt-?i\b|\bskyactiv-g\b|\bi-vtec\b|\bt-gdi\b|\bmpi\b"),
]


def extraire_carburant(t: str) -> str | None:
    m = re.search(r"(?:energie|carburant)\s*:?\s*(\w+)", t)
    if m:
        v = m.group(1)
        for nom, motif in CARBURANTS:
            if re.search(motif, v):
                return nom
    for nom, motif in CARBURANTS:
        if re.search(motif, t):
            return nom
    return None


BOITE_AUTO = r"\bautomatique\b|\bbva\d?\b|\beat ?[68]\b|\bedc\b|\bdsg\s*-?\d?\b|\bcvt\b|\btiptronic\b|\bs[- ]?tronic\b|\bpowershift\b|\bsteptronic\b|\bdct\b|\bbvr\b|\betg\b|\bauto\b"
BOITE_MANU = r"\bmanuelle\b|\bbvm\d?\b|\bboite meca\w*\b|\bmecanique\b"


def extraire_boite(t: str) -> str | None:
    m = re.search(r"boite(?: de vitesses?)?\s*:?\s*(\w+)", t)
    if m:
        v = m.group(1)
        if re.search(BOITE_MANU, v):
            return "manuelle"
        if re.search(BOITE_AUTO, v):
            return "automatique"
    manu = re.search(BOITE_MANU, t)
    auto = re.search(BOITE_AUTO, t)
    if manu and not auto:
        return "manuelle"
    if auto and not manu:
        return "automatique"
    return None


def extraire_vendeur(t: str) -> str | None:
    if re.search(r"\bparticulier\b", t) and not re.search(r"\bprofessionnel\b|\bgarage\b|\bconcession", t):
        return "particulier"
    if re.search(r"\bprofessionnel\b|\bvendeur pro\b|\bgarage\b|\bconcession\w*\b|\bsiret\b|\bgarantie \d+ mois\b|\bautomobiles\b|\bauto ?center\b|\bnegociant\b", t):
        return "pro"
    return None


def extraire_departement(t: str) -> str | None:
    m = re.search(r"\((\d{5})\)", t) or re.search(r"\b([a-z][a-z\-' ]{2,30}) (\d{5})\b(?!\s*(?:€|km|eur))", t)
    if m:
        cp = m.group(m.lastindex or 1)
        if cp.startswith("20"):
            return "2a" if int(cp) < 20200 else "2b"
        return cp[:2] if not cp.startswith("97") else cp[:3]
    m = re.search(r"\((\d{2})\)", t)
    if m:
        return m.group(1)
    return None


def completer(annonce: Annonce, source: str = "annonce") -> Annonce:
    """Complète les champs vides d'une annonce à partir de son texte (sans écraser l'existant)."""
    t = normaliser(annonce.texte_complet())
    if not t.strip():
        return annonce
    extracteurs = {
        "prix": extraire_prix,
        "kilometrage": extraire_km,
        "annee": extraire_annee,
        "puissance_ch": extraire_puissance,
        "carburant": extraire_carburant,
        "boite": extraire_boite,
        "type_vendeur": extraire_vendeur,
        "departement": extraire_departement,
    }
    for champ, fn in extracteurs.items():
        if getattr(annonce, champ) is None:
            v = fn(t)
            if v is not None:
                setattr(annonce, champ, v)
                annonce.provenance.setdefault(champ, f"texte de l'{source}")
    return annonce
