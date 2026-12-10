import json
from types import SimpleNamespace

import pytest
from pydantic import SecretStr

from autohunter.ai import AnalysteIA, BudgetDepasse, IAIndisponible, Image
from autohunter.models import Annonce


def _ia(services, cle=True):
    s = services.settings.model_copy(update={"anthropic_api_key": SecretStr("cle-test") if cle else None})
    return AnalysteIA(s, services.cfg, services.db)


class FauxMessages:
    def __init__(self, contenu: dict, stop="end_turn"):
        self.contenu, self.stop, self.appels = contenu, stop, []

    async def create(self, **params):
        self.appels.append(params)
        return SimpleNamespace(
            model=params["model"], stop_reason=self.stop,
            usage=SimpleNamespace(input_tokens=3000, output_tokens=800, cache_read_input_tokens=0,
                                  cache_creation_input_tokens=1200),
            content=[SimpleNamespace(type="text", text=json.dumps(self.contenu))],
        )


REPONSE = {"synthese": "Bonne base.", "verifie": ["a"], "declare_vendeur": ["b"], "estime": [], "inconnu": ["c"],
           "photos": ["Photo 1 : rayure aile avant gauche"], "risques": [], "score_visuel": 0.8,
           "kilometrage_compteur_lu": 81000}


def _brancher(ia, messages):
    ia._client = SimpleNamespace(messages=messages, beta=SimpleNamespace(messages=messages))


async def test_sans_cle(services):
    ia = _ia(services, cle=False)
    r = services.pipeline.analyser(Annonce(identifiant="1", description="Mazda 3 2017 80 000 km 8 500 €"))
    with pytest.raises(IAIndisponible):
        await ia.analyser(r.analyse)


async def test_analyse_et_cout(services):
    ia = _ia(services)
    m = FauxMessages(REPONSE)
    _brancher(ia, m)
    r = services.pipeline.analyser(Annonce(identifiant="1", description="Mazda 3 2017 80 000 km 8 500 €"))
    res = await ia.analyser(r.analyse, images=[Image(b"\xff\xd8fake")])
    assert res["score_visuel"] == 0.8 and res["modele"] == "claude-opus-5-5"
    p = m.appels[0]
    assert p["output_config"]["effort"] == "medium" and p["fallbacks"] == "default"
    assert p["system"][0]["cache_control"] == {"type": "ephemeral"}
    attendu = (3000 * 4 + 800 * 20 + 1200 * 5) / 1e6
    assert ia.depense_usd() == pytest.approx(attendu)


async def test_sans_photo_pas_de_score_visuel(services):
    ia = _ia(services)
    _brancher(ia, FauxMessages(REPONSE))
    r = services.pipeline.analyser(Annonce(identifiant="1", description="Mazda 3 2017"))
    res = await ia.analyser(r.analyse)
    assert res["score_visuel"] is None


async def test_budget_plafonne(services):
    ia = _ia(services)
    services.db.ia_enregistrer("x", "claude-opus-5-5", 0, 0, 0, 0, 9.95)
    _brancher(ia, FauxMessages(REPONSE))
    r = services.pipeline.analyser(Annonce(identifiant="1", description="Mazda 3 2017"))
    with pytest.raises(BudgetDepasse):
        await ia.analyser(r.analyse)


async def test_refus_et_modele_inconnu(services):
    ia = _ia(services)
    _brancher(ia, FauxMessages(REPONSE, stop="refusal"))
    r = services.pipeline.analyser(Annonce(identifiant="1", description="Mazda 3 2017"))
    with pytest.raises(IAIndisponible):
        await ia.analyser(r.analyse)
    services.cfg.modifier("modele_ia", "claude-inconnu-9")
    with pytest.raises(IAIndisponible, match="Tarif inconnu"):
        await ia.analyser(r.analyse)


async def test_extraction_captures(services):
    ia = _ia(services)
    _brancher(ia, FauxMessages({"titre": "Mazda 3", "prix": 8500, "kilometrage": 80000, "annee": 2017,
                                "marque": "Mazda", "modele": "3", "version": "2.0 Skyactiv-G 120", "carburant": "essence",
                                "boite": "manuelle", "puissance_ch": 120, "type_vendeur": "pro", "nom_vendeur": None,
                                "ville": "Caen", "departement": "14", "description": None}))
    a = await ia.extraire([Image(b"x")], None)
    assert a.prix == 8500 and a.collecte_via == "captures" and "prix" in a.provenance
    r = services.pipeline.analyser(a)
    assert r.analyse.identification.modele.valeur == "mazda3"
