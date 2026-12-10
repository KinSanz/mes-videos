"""Lecture ponctuelle d'une page d'annonce, uniquement si le robots.txt du site l'autorise.

Aucun contournement : pas de proxy, pas d'usurpation de navigateur, pas de nouvel essai en cas de
blocage (403/429/captcha). Si la lecture est refusée, AutoHunter le dit et propose d'envoyer le
texte ou des captures de l'annonce.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from urllib.parse import urlsplit
from urllib.robotparser import RobotFileParser

import httpx
from selectolax.lexbor import LexborHTMLParser as HTMLParser

from .models import Annonce

USER_AGENT = "AutoHunter/0.1 (assistant personnel; lecture ponctuelle a la demande)"
ROBOT_NAME = "AutoHunter"
TIMEOUT = httpx.Timeout(15.0, connect=10.0)

PLATEFORMES = {
    "leboncoin.fr": "leboncoin",
    "lacentrale.fr": "lacentrale",
    "autoscout24.fr": "autoscout24",
    "paruvendu.fr": "paruvendu",
    "ouestfrance-auto.com": "ouestfrance-auto",
    "aramisauto.com": "aramisauto",
    "spoticar.fr": "spoticar",
}

URL_RE = re.compile(r"https?://[^\s<>\"')]+", re.I)


class LectureRefusee(Exception):
    """La page ne peut pas être lue de façon conforme (robots.txt, blocage, erreur)."""


def plateforme_de(url: str) -> str:
    hote = urlsplit(url).netloc.lower()
    for dom, nom in PLATEFORMES.items():
        if hote == dom or hote.endswith("." + dom):
            return nom
    return hote.removeprefix("www.") or "inconnue"


def identifiant_de(url: str) -> str | None:
    m = re.search(r"/(\d{6,})(?:\.htm|/|$|\?)", url) or re.search(r"-(\d{6,})(?:\.htm|/|$|\?)", url)
    return m.group(1) if m else None


def extraire_urls(texte: str) -> list[str]:
    return [u.rstrip(".,;") for u in URL_RE.findall(texte or "")]


@dataclass
class ResultatLecture:
    annonce: Annonce
    methode: str  # json-ld | meta | texte


async def robots_autorise(client: httpx.AsyncClient, url: str) -> bool:
    p = urlsplit(url)
    robots_url = f"{p.scheme}://{p.netloc}/robots.txt"
    try:
        r = await client.get(robots_url)
    except httpx.HTTPError as e:
        raise LectureRefusee(f"robots.txt inaccessible ({type(e).__name__}) : lecture non tentée") from e
    if r.status_code in (401, 403):
        return False
    if r.status_code >= 400:
        # Pas de robots.txt : la convention autorise l'accès.
        return True
    rp = RobotFileParser()
    rp.parse(r.text.splitlines())
    if not rp.can_fetch(ROBOT_NAME, url):
        return False
    # Certains sites interdisent tout robot en commentaire seulement : on le respecte aussi.
    if re.search(r"forbidden to use (?:search )?robots|interdit d.utiliser des robots", r.text, re.I):
        return False
    return True


async def lire_page(url: str, client: httpx.AsyncClient | None = None) -> ResultatLecture:
    propre = client is None
    client = client or httpx.AsyncClient(headers={"User-Agent": USER_AGENT, "Accept-Language": "fr-FR,fr"},
                                         timeout=TIMEOUT, follow_redirects=True)
    try:
        if not await robots_autorise(client, url):
            raise LectureRefusee("le site interdit la lecture automatique de ses pages (robots.txt)")
        try:
            r = await client.get(url)
        except httpx.HTTPError as e:
            raise LectureRefusee(f"page inaccessible ({type(e).__name__})") from e
        if r.status_code in (403, 429) or "captcha" in r.text[:5000].lower():
            raise LectureRefusee("le site a bloqué la lecture (protection anti-robot) : aucun contournement tenté")
        if r.status_code >= 400:
            raise LectureRefusee(f"la page a répondu avec l'erreur {r.status_code}")
        return analyser_html(r.text, str(r.url))
    finally:
        if propre:
            await client.aclose()


def _jsonld_objets(arbre: HTMLParser) -> list[dict]:
    objets: list[dict] = []
    for n in arbre.css('script[type="application/ld+json"]'):
        try:
            data = json.loads(n.text() or "")
        except json.JSONDecodeError:
            continue
        pile = data if isinstance(data, list) else [data]
        while pile:
            o = pile.pop()
            if isinstance(o, dict):
                if "@graph" in o and isinstance(o["@graph"], list):
                    pile.extend(o["@graph"])
                objets.append(o)
    return objets


def _num(v) -> int | None:
    if v is None:
        return None
    if isinstance(v, dict):
        v = v.get("value") or v.get("price")
    try:
        return int(float(str(v).replace(" ", "").replace(",", ".")))
    except ValueError:
        return None


def _nom(v) -> str | None:
    if isinstance(v, dict):
        return v.get("name")
    if isinstance(v, list) and v:
        return _nom(v[0])
    return str(v) if v else None


def analyser_html(html: str, url: str) -> ResultatLecture:
    arbre = HTMLParser(html)
    a = Annonce(url=url, plateforme=plateforme_de(url), identifiant=identifiant_de(url), collecte_via="page")
    methode = "texte"
    for o in _jsonld_objets(arbre):
        types = o.get("@type")
        types = types if isinstance(types, list) else [types]
        if not any(t in ("Car", "Vehicle", "Product", "Offer", "MotorizedBicycle") for t in types):
            continue
        methode = "json-ld"
        src = "page de l'annonce (données structurées)"
        a.titre = a.titre or o.get("name")
        a.description = a.description or o.get("description")
        a.marque = a.marque or _nom(o.get("brand") or o.get("manufacturer"))
        a.modele = a.modele or _nom(o.get("model"))
        offres = o.get("offers")
        if isinstance(offres, list) and offres:
            offres = offres[0]
        if isinstance(offres, dict):
            a.prix = a.prix or _num(offres.get("price"))
            vendeur = offres.get("seller")
            if isinstance(vendeur, dict):
                a.nom_vendeur = a.nom_vendeur or vendeur.get("name")
                if vendeur.get("@type") in ("AutoDealer", "Organization", "LocalBusiness", "AutomotiveBusiness"):
                    a.type_vendeur = a.type_vendeur or "pro"
        a.kilometrage = a.kilometrage or _num(o.get("mileageFromOdometer"))
        annee = o.get("vehicleModelDate") or o.get("modelDate") or o.get("productionDate") \
            or o.get("dateVehicleFirstRegistered")
        if annee and re.match(r"(19|20)\d{2}", str(annee)):
            a.annee = a.annee or int(str(annee)[:4])
        moteur = o.get("vehicleEngine")
        if isinstance(moteur, dict):
            p = moteur.get("enginePower")
            if isinstance(p, dict) and str(p.get("unitCode", "")).upper() in ("BHP", "N12", "HP", ""):
                a.puissance_ch = a.puissance_ch or _num(p)
            a.version = a.version or moteur.get("name")
        a.version = a.version or o.get("vehicleConfiguration")
        img = o.get("image")
        if isinstance(img, str):
            a.photos.append(img)
        elif isinstance(img, list):
            a.photos += [i if isinstance(i, str) else i.get("url") for i in img if i]
        for champ in ("titre", "prix", "kilometrage", "annee", "marque", "puissance_ch", "type_vendeur"):
            if getattr(a, champ) is not None:
                a.provenance.setdefault(champ, src)
    # Méta OpenGraph en complément
    def meta(prop: str) -> str | None:
        n = arbre.css_first(f'meta[property="{prop}"]') or arbre.css_first(f'meta[name="{prop}"]')
        return n.attributes.get("content") if n else None

    if not a.titre and meta("og:title"):
        a.titre, methode = meta("og:title"), "meta" if methode == "texte" else methode
    if not a.description and meta("og:description"):
        a.description = meta("og:description")
    if not a.photos and meta("og:image"):
        a.photos.append(meta("og:image"))
    if not a.titre:
        t = arbre.css_first("title")
        a.titre = t.text(strip=True) if t else None
    if methode != "json-ld":
        corps = arbre.body
        if corps:
            for n in corps.css("script, style, nav, footer, header"):
                n.decompose()
            texte = re.sub(r"\s+", " ", corps.text(separator=" "))[:6000]
            a.description = ((a.description or "") + "\n" + texte).strip()
    a.photos = [p for p in dict.fromkeys(a.photos) if p and p.startswith("http")][:12]
    return ResultatLecture(annonce=a, methode=methode)
