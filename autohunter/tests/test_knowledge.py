from autohunter.models import Annonce


def _probs(services, **kw):
    a = Annonce(**kw)
    from autohunter.extract import completer

    completer(a)
    ident = services.kb.identifier(a)
    return ident, services.kb.problemes(a, ident, [], [], True)


def test_toutes_les_fiches_sont_sourcees(services):
    assert len(services.kb.fiches) >= 9
    for f in services.kb.fiches:
        for p in f.problemes:
            assert p["sources"], f.id
            assert all(s["url"].startswith("https://") for s in p["sources"])


def test_puretech_130_veto(services):
    ident, probs = _probs(services, titre="Peugeot 308 1.2 PureTech 130 BVM6", description="2017, essence")
    assert ident.marque.valeur == "peugeot" and ident.modele.valeur == "308"
    assert ident.generation.valeur == "308 II (T9)"
    assert any(p.veto_effectif for p in probs)


def test_puretech_atmospherique_non_concerne(services):
    _, probs = _probs(services, titre="Peugeot 208 1.2 PureTech 82", description="2017, essence")
    assert probs == []


def test_h5ft_hors_periode(services):
    _, probs = _probs(services, titre="Renault Captur 1.2 TCe 120", description="2019, essence")
    assert not any(p.veto_effectif for p in probs)


def test_dsg7_puissante_peu_probable(services):
    _, probs = _probs(services, titre="Volkswagen Golf GTI DSG7 220 ch", description="2013, essence")
    assert probs and all(p.applicabilite == "peu_probable" and not p.veto_effectif for p in probs)


def test_veto_desactivable(services):
    a = Annonce(titre="Peugeot 308 1.2 PureTech 130", description="2017 essence")
    from autohunter.extract import completer

    completer(a)
    ident = services.kb.identifier(a)
    probs = services.kb.problemes(a, ident, ["psa_puretech_12_turbo"], [], True)
    assert probs and not any(p.veto_effectif for p in probs)


def test_vigilance_promue_en_veto(services):
    a = Annonce(titre="Peugeot 3008 1.6 THP 156", description="2014 essence")
    from autohunter.extract import completer

    completer(a)
    ident = services.kb.identifier(a)
    assert not any(p.veto_effectif for p in services.kb.problemes(a, ident, [], [], True))
    assert any(p.veto_effectif for p in services.kb.problemes(a, ident, [], ["psa_bmw_16_thp_ep6"], True))


def test_fiches_non_validees_ignorables(services):
    _, probs = _probs(services, titre="Peugeot 308 1.2 PureTech 130", description="2017")
    a = Annonce(titre="Peugeot 308 1.2 PureTech 130", description="2017")
    ident = services.kb.identifier(a)
    assert services.kb.problemes(a, ident, [], [], utiliser_non_valides=False) == []


def test_annee_incoherente(services):
    ident, _ = _probs(services, titre="Peugeot 2008 1.2 PureTech 82", description="2010")
    assert ident.annee_hors_generations
