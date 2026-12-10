import pytest

from autohunter.extract import (
    completer,
    extraire_annee,
    extraire_boite,
    extraire_carburant,
    extraire_departement,
    extraire_km,
    extraire_prix,
    extraire_puissance,
    extraire_vendeur,
    normaliser,
)
from autohunter.models import Annonce


@pytest.mark.parametrize("texte,attendu", [
    ("prix : 8 490 €", 8490), ("8.490€", 8490), ("9 990 eur", 9990), ("12500 euros", 12500),
    ("2018, 98 500 km", None),
])
def test_prix(texte, attendu):
    assert extraire_prix(normaliser(texte)) == attendu


@pytest.mark.parametrize("texte,attendu", [
    ("98 500 km", 98500), ("kilométrage : 120000", 120000), ("2018 - 45.000 kms", 45000), ("8 490 €", None),
])
def test_km(texte, attendu):
    assert extraire_km(normaliser(texte)) == attendu


@pytest.mark.parametrize("texte,attendu", [
    ("Mise en circulation : 03/2016", 2016), ("Année 2018", 2018), ("2015, 87 000 km", 2015),
    ("1.2 PureTech 130 · 9 990 €", None), ("immatriculée le 12/05/2017", 2017),
])
def test_annee(texte, attendu):
    assert extraire_annee(normaliser(texte)) == attendu


def test_puissance_et_carburant_et_boite():
    t = normaliser("Peugeot 308 1.2 PureTech 130 ch S&S BVM6, essence")
    assert extraire_puissance(t) == 130
    assert extraire_carburant(t) == "essence"
    assert extraire_boite(t) == "manuelle"
    assert extraire_carburant(normaliser("Clio 1.5 dCi 90")) == "diesel"
    assert extraire_boite(normaliser("Golf 1.4 TSI DSG7")) == "automatique"
    assert extraire_boite(normaliser("Golf 1.4 TSI")) is None


def test_vendeur_et_departement():
    assert extraire_vendeur(normaliser("Vendeur professionnel, garantie 6 mois")) == "pro"
    assert extraire_vendeur(normaliser("Vente entre particulier")) == "particulier"
    assert extraire_departement(normaliser("Garage, Caen (14000)")) == "14"
    assert extraire_departement(normaliser("Lisieux 14100")) == "14"
    assert extraire_departement(normaliser("prix 12500 €")) is None


def test_completer_ne_remplace_pas_l_existant():
    a = Annonce(titre="Clio 2017 90 000 km 7 990 €", prix=7500)
    completer(a)
    assert a.prix == 7500
    assert a.kilometrage == 90000 and a.annee == 2017
    assert a.provenance["kilometrage"].startswith("texte")
