from autohunter.models import Annonce


def A(**kw):
    kw.setdefault("plateforme", "test")
    return Annonce(**kw)


def test_particulier_ecarte(services):
    r = services.pipeline.analyser(A(identifiant="1", titre="Mazda 3 2.0 120 ch",
                                     description="particulier, 2016, 90 000 km, essence, manuelle, 8 000 €"))
    assert r.analyse.verdict == "ÉCARTÉE"
    assert not services.pipeline.doit_notifier(r)


def test_budget_depasse_ecarte(services):
    r = services.pipeline.analyser(A(identifiant="2", titre="Mazda 3",
                                     description="garage, 2018, 50 000 km, essence, 12 900 €"))
    assert any("budget" in x for x in r.analyse.eliminatoire)


def test_motorisation_inconnue_plafonnee(services):
    r = services.pipeline.analyser(A(identifiant="3", titre="Voiture mystère",
                                     description="garage, 2019, 40 000 km, essence, manuelle, 130 ch, 8 000 €"))
    assert r.analyse.sous_scores["fiabilite"] is None
    assert r.analyse.score <= 75


def test_bonne_annonce_notifiee(services):
    r = services.pipeline.analyser(A(identifiant="4", titre="Mazda 3 2.0 Skyactiv-G 120 ch",
                                     description="Concession, Caen (14000). 2017, 80 000 km, essence, manuelle, "
                                                 "garantie 12 mois, carnet d'entretien, 8 500 €"))
    assert r.analyse.score >= 70, r.analyse.sous_scores
    assert services.pipeline.doit_notifier(r)


def test_indices_suspects_penalisent(services):
    base = "Concession, 2017, 80 000 km, essence, manuelle, 8 500 €, Mazda 3 2.0 120 ch"
    r1 = services.pipeline.analyser(A(identifiant="5", description=base), enregistrer=False)
    r2 = services.pipeline.analyser(A(identifiant="6", description=base + " export, sans CT, vendu en l'état"),
                                    enregistrer=False)
    assert r2.analyse.score < r1.analyse.score
    assert len(r2.analyse.alertes) >= 3


def test_historique_prix_et_baisse(services):
    p = services.pipeline
    r1 = p.analyser(A(identifiant="7", description="Mazda 3, garage, 2017, 80 000 km, essence, 9 200 €"))
    p.marquer_notifiee(r1.analyse.listing_id)
    r2 = p.analyser(A(identifiant="7", description="Mazda 3, garage, 2017, 80 000 km, essence, 8 700 €"))
    assert not r2.nouvelle and r2.baisse_prix == (9200, 8700)
    assert [x[1] for x in p.historique_prix(r1.analyse.listing_id)] == [9200, 8700]
    r3 = p.analyser(A(identifiant="7", description="Mazda 3, garage, 2017, 80 000 km, essence, 8 700 €"))
    assert r3.baisse_prix is None and r3.deja_notifiee and not p.doit_notifier(r3)


def test_doublon_inter_plateformes(services):
    p = services.pipeline
    d = "Mazda 3 2.0 120 ch, garage, Caen (14000), 2017, 80 400 km, essence, manuelle, 8 600 €"
    r1 = p.analyser(Annonce(plateforme="lacentrale", identifiant="a1", description=d))
    r2 = p.analyser(Annonce(plateforme="leboncoin", identifiant="b2", description=d.replace("80 400", "80 900")))
    assert r2.doublon_de == r1.analyse.listing_id
    assert not p.doit_notifier(r2)


def test_ignorer_bloque_notification(services):
    p = services.pipeline
    d = "Mazda 3 2.0 Skyactiv-G 120 ch, Concession, (14000), 2017, 80 000 km, essence, manuelle, garantie, 8 500 €"
    r = p.analyser(A(identifiant="9", description=d))
    p.action(r.analyse.listing_id, "ignore")
    r2 = p.analyser(A(identifiant="9", description=d.replace("8 500", "8 000")))
    assert not p.doit_notifier(r2)


def test_cote_exclut_donnees_de_test(services):
    p = services.pipeline
    for i in range(5):
        p.analyser(A(identifiant=f"t{i}", description=f"Mazda 3, garage, 2017, 80 000 km, essence, {8000 + i * 100} €"),
                   test=True)
    r = p.analyser(A(identifiant="x", description="Mazda 3, garage, 2017, 80 000 km, essence, 8 500 €"))
    assert r.analyse.cote.echantillon == 0


def test_cote_calculee(services):
    p = services.pipeline
    for i in range(6):
        p.analyser(A(identifiant=f"c{i}", description=f"Mazda 3, garage, 2017, {75000 + i * 2000} km, essence, "
                                                     f"{9000 + i * 100} €"))
    r = p.analyser(A(identifiant="y", description="Mazda 3, garage, 2017, 80 000 km, essence, 8 000 €"))
    c = r.analyse.cote
    assert c.echantillon == 6 and c.niveau == "moyenne" and c.mediane == 9250
    assert c.ecart_pct < -10
