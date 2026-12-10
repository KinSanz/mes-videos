from pathlib import Path

import httpx
import pytest

from autohunter.fetch import LectureRefusee, analyser_html, identifiant_de, lire_page, plateforme_de
from autohunter.ingest.email_parser import EmailAlerte, analyser_email, extraire_annonces_texte

FIX = Path(__file__).parent / "fixtures" / "emails"


def test_email_html_synthetique(services):
    mail = analyser_email(EmailAlerte(message_id="m1", expediteur="alertes@lacentrale.fr", sujet="Nouvelles annonces",
                                      html=(FIX / "synthetique_alerte.html").read_text(), texte=None))
    assert len(mail.annonces) == 2  # le lien de recherche est ignoré, les doublons de lien fusionnés
    a1, a2 = mail.annonces
    assert a1.plateforme == "lacentrale" and a1.identifiant == "69112345678"
    assert a1.url == "https://www.lacentrale.fr/auto-occasion-annonce-69112345678.html"
    assert a1.photos == ["https://img.example.com/1.jpg"]
    r = services.pipeline.analyser(a1)
    assert (r.analyse.annonce.prix, r.analyse.annonce.kilometrage, r.analyse.annonce.annee) == (8790, 82000, 2017)
    assert r.analyse.annonce.type_vendeur == "pro"
    r2 = services.pipeline.analyser(a2)
    assert r2.analyse.veto  # 1.2 PureTech 130


def test_email_texte_brut():
    t = "Renault Clio IV 1.5 dCi 90\n2016 - 110 000 km - 7 200 €\nhttps://www.lacentrale.fr/auto-occasion-annonce-69100000001.html\n"
    annonces = extraire_annonces_texte(t)
    assert len(annonces) == 1 and "110 000 km" in annonces[0].description


def test_plateforme_et_identifiant():
    assert plateforme_de("https://www.leboncoin.fr/ad/voitures/2876543210") == "leboncoin"
    assert identifiant_de("https://www.leboncoin.fr/ad/voitures/2876543210") == "2876543210"


JSONLD = """<html><head><script type="application/ld+json">{"@context":"https://schema.org","@type":"Car",
"name":"Toyota Auris 1.8 Hybrid 136h","brand":{"@type":"Brand","name":"Toyota"},"model":"Auris",
"mileageFromOdometer":{"@type":"QuantitativeValue","value":"95000","unitCode":"KMT"},"vehicleModelDate":"2016",
"vehicleEngine":{"@type":"EngineSpecification","name":"1.8 Hybrid","enginePower":{"value":136,"unitCode":"BHP"}},
"image":["https://img.example.com/a.jpg"],"offers":{"@type":"Offer","price":"9400","priceCurrency":"EUR",
"seller":{"@type":"AutoDealer","name":"Garage Exemple"}}}</script></head><body>x</body></html>"""


def test_jsonld():
    a = analyser_html(JSONLD, "https://www.example.com/annonce/1234567").annonce
    assert (a.prix, a.kilometrage, a.annee, a.puissance_ch) == (9400, 95000, 2016, 136)
    assert a.type_vendeur == "pro" and a.nom_vendeur == "Garage Exemple"
    assert a.provenance["prix"].startswith("page")


def _client(robots: str, page: str = JSONLD, statut_page: int = 200, statut_robots: int = 200):
    appels = []

    def handler(req: httpx.Request) -> httpx.Response:
        appels.append(req.url.path)
        if req.url.path == "/robots.txt":
            return httpx.Response(statut_robots, text=robots)
        return httpx.Response(statut_page, text=page)

    return httpx.AsyncClient(transport=httpx.MockTransport(handler)), appels


async def test_lecture_autorisee():
    c, appels = _client("User-agent: *\nDisallow: /admin\n")
    r = await lire_page("https://www.example.com/annonce/1234567", c)
    assert r.methode == "json-ld" and appels == ["/robots.txt", "/annonce/1234567"]


async def test_robots_interdit_aucune_requete_page():
    c, appels = _client("User-agent: *\nDisallow: /\n")
    with pytest.raises(LectureRefusee):
        await lire_page("https://www.example.com/annonce/1234567", c)
    assert appels == ["/robots.txt"]


async def test_robots_commentaire_interdiction():
    c, appels = _client("# It's forbidden to use search robots or other automatic methods\nUser-agent: Googlebot\nAllow: /\n")
    with pytest.raises(LectureRefusee):
        await lire_page("https://www.example.com/annonce/1", c)
    assert appels == ["/robots.txt"]


async def test_blocage_anti_robot_sans_nouvel_essai():
    c, appels = _client("User-agent: *\nAllow: /\n", statut_page=403)
    with pytest.raises(LectureRefusee, match="aucun contournement"):
        await lire_page("https://www.example.com/annonce/1", c)
    assert appels.count("/annonce/1") == 1
