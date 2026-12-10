import pytest

from autohunter.config import ConfigError


def test_valeurs_par_defaut(services):
    cfg = services.cfg
    assert cfg["budget.max"] == 10000
    assert cfg["vendeur.pro_obligatoire"] is True
    assert "14" in cfg["zone.departements_prioritaires"]


def test_modifier_avec_alias_et_persistance(services):
    cfg = services.cfg
    cle, avant, apres = cfg.modifier("budget", "9 500 €")
    assert (cle, avant, apres) == ("budget.max", 10000, 9500)
    cfg.reload()
    assert cfg["budget.max"] == 9500
    cfg.modifier("carburants", "essence, diesel")
    assert cfg["carburants.acceptes"] == ["essence", "diesel"]
    cfg.modifier("auto", "non")
    assert cfg["boite.automatique_acceptee"] is False
    cfg.modifier("departements", "14,50")
    assert cfg["zone.departements_prioritaires"] == ["14", "50"]


def test_reinitialiser(services):
    cfg = services.cfg
    cfg.modifier("km", "140000")
    cle, val = cfg.reinitialiser("km")
    assert cle == "kilometrage.max" and val == 180000


@pytest.mark.parametrize("cle,valeur", [
    ("budget", "beaucoup"), ("seuil", "150"), ("boite", "robotisee"), ("carburants", "kerosene"),
    ("inexistant", "1"), ("departements", "14,abc"), ("modele_ia", "gpt"),
])
def test_validation(services, cle, valeur):
    with pytest.raises(ConfigError):
        services.cfg.modifier(cle, valeur)
