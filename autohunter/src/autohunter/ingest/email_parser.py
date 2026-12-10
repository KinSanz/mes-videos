"""Extraction des annonces contenues dans les e-mails d'alerte des plateformes.

Le format exact des e-mails sera calibré sur de vrais e-mails (Phase 0). Ce parseur générique :
  1. repère les liens vers des pages d'annonce des plateformes connues ;
  2. récupère le texte du bloc HTML qui entoure chaque lien (titre, prix, km, ville…) ;
  3. récupère l'image la plus proche dans ce bloc.
Il ne devine rien : un champ absent du bloc reste vide.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from urllib.parse import parse_qs, unquote, urlsplit

from selectolax.lexbor import LexborHTMLParser as HTMLParser
from selectolax.lexbor import LexborNode as Node

from ..fetch import identifiant_de, plateforme_de
from ..models import Annonce

# Motifs d'URL d'une page d'annonce (et non d'une page de recherche) par plateforme.
MOTIFS_ANNONCE = {
    "leboncoin": re.compile(r"leboncoin\.fr/(?:ad/)?(?:voitures|ad)/\d+|leboncoin\.fr/voitures/\d+", re.I),
    "lacentrale": re.compile(r"lacentrale\.fr/auto-occasion-annonce-\d+", re.I),
    "autoscout24": re.compile(r"autoscout24\.fr/(?:offres|annonces)/[\w\-]+", re.I),
    "paruvendu": re.compile(r"paruvendu\.fr/a/voiture-occasion/[\w\-/]+\d+", re.I),
    "ouestfrance-auto": re.compile(r"ouestfrance-auto\.com/voiture-occasion/[\w\-/]+\d+", re.I),
}
EXPEDITEURS = {
    "leboncoin": ("leboncoin.fr",),
    "lacentrale": ("lacentrale.fr",),
    "autoscout24": ("autoscout24",),
    "paruvendu": ("paruvendu.fr",),
    "ouestfrance-auto": ("ouestfrance-auto.com",),
}


@dataclass
class EmailAlerte:
    message_id: str
    expediteur: str
    sujet: str
    html: str | None
    texte: str | None
    annonces: list[Annonce] = field(default_factory=list)


def plateforme_expediteur(expediteur: str) -> str | None:
    exp = expediteur.lower()
    for nom, domaines in EXPEDITEURS.items():
        if any(d in exp for d in domaines):
            return nom
    return None


def _desembaler(url: str) -> str:
    """Les e-mails passent souvent les liens par un redirecteur de suivi : on récupère la cible."""
    q = parse_qs(urlsplit(url).query)
    for cle in ("url", "u", "target", "redirect", "to", "link"):
        if cle in q and q[cle][0].startswith("http"):
            return unquote(q[cle][0])
    return url


def _url_annonce(href: str) -> tuple[str, str] | None:
    href = _desembaler(href)
    for nom, motif in MOTIFS_ANNONCE.items():
        if motif.search(href):
            propre = href.split("?")[0].split("#")[0]
            return nom, propre
    return None


def _bloc(n: Node, max_montees: int = 6) -> Node:
    """Remonte jusqu'au conteneur de l'annonce (cellule/ligne de tableau typique des e-mails)."""
    cur = n
    for _ in range(max_montees):
        parent = cur.parent
        if parent is None:
            break
        if parent.tag in ("td", "tr", "table", "div", "li") and len(parent.text(strip=True)) > 40:
            liens = {(_url_annonce(a.attributes.get("href") or "") or ("", ""))[1]
                     for a in parent.css("a[href]")} - {""}
            if len(liens) > 1:
                break
            cur = parent
            if parent.tag in ("tr", "li"):
                break
        else:
            cur = parent
    return cur


def extraire_annonces_html(html: str, plateforme_defaut: str | None = None) -> list[Annonce]:
    arbre = HTMLParser(html)
    vues: dict[str, Annonce] = {}
    for lien in arbre.css("a[href]"):
        res = _url_annonce(lien.attributes.get("href") or "")
        if not res:
            continue
        plateforme, url = res
        if url in vues:
            continue
        bloc = _bloc(lien)
        texte = re.sub(r"\s+", " ", bloc.text(separator=" ", strip=True))
        titre = lien.text(strip=True) or None
        img = bloc.css_first("img[src]")
        photo = img.attributes.get("src") if img else None
        a = Annonce(
            plateforme=plateforme or plateforme_defaut or plateforme_de(url),
            identifiant=identifiant_de(url),
            url=url,
            titre=titre if titre and len(titre) > 3 else None,
            description=texte,
            photos=[photo] if photo and photo.startswith("http") else [],
            collecte_via="email",
        )
        vues[url] = a
    return list(vues.values())


def extraire_annonces_texte(texte: str, plateforme_defaut: str | None = None) -> list[Annonce]:
    out: dict[str, Annonce] = {}
    lignes = texte.splitlines()
    for i, ligne in enumerate(lignes):
        for brut in re.findall(r"https?://\S+", ligne):
            res = _url_annonce(brut.strip("<>()"))
            if not res or res[1] in out:
                continue
            contexte = " ".join(lignes[max(0, i - 4): i + 1])
            out[res[1]] = Annonce(plateforme=res[0], identifiant=identifiant_de(res[1]), url=res[1],
                                  description=re.sub(r"https?://\S+", "", contexte).strip(),
                                  collecte_via="email")
    return list(out.values())


def analyser_email(mail: EmailAlerte) -> EmailAlerte:
    plat = plateforme_expediteur(mail.expediteur)
    annonces = extraire_annonces_html(mail.html, plat) if mail.html else []
    if not annonces and mail.texte:
        annonces = extraire_annonces_texte(mail.texte, plat)
    for a in annonces:
        a.provenance.setdefault("description", f"e-mail d'alerte {a.plateforme}")
    mail.annonces = annonces
    return mail
