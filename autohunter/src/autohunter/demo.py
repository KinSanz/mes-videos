"""Démonstration hors ligne sur des annonces FICTIVES (aucune donnée réelle)."""

from __future__ import annotations

import random
import re
from html import unescape

from .models import Annonce
from .render import fiche_annonce
from .services import assembler
from .settings import get_settings

EXEMPLES = [
    Annonce(plateforme="exemple", identifiant="demo1", collecte_via="test",
            titre="[EXEMPLE FICTIF] Peugeot 308 1.2 PureTech 130 S&S BVM6 Allure",
            description="Garage Exemple Automobiles, Caen (14000). Année 2017, 98 500 km, essence, boîte manuelle, "
                        "130 ch. Garantie 6 mois. Carnet d'entretien. Prix : 8 490 €"),
    Annonce(plateforme="exemple", identifiant="demo2", collecte_via="test",
            titre="[EXEMPLE FICTIF] Mazda 3 2.0 Skyactiv-G 120 ch Dynamique",
            description="Concession Exemple, Lisieux (14100). Mise en circulation 03/2016, 104 000 km, essence, "
                        "boîte manuelle 6 rapports, 120 ch. Entretien à jour, factures. Garantie 12 mois. 8 900 €"),
    Annonce(plateforme="exemple", identifiant="demo3", collecte_via="test",
            titre="[EXEMPLE FICTIF] Renault Clio IV 1.2 TCe 120 EDC Intens",
            description="Vendeur professionnel, Rouen (76000). 2015, 87 000 km, essence, automatique EDC, 120 ch. 7 490 €"),
    Annonce(plateforme="exemple", identifiant="demo4", collecte_via="test",
            titre="[EXEMPLE FICTIF] Volkswagen Golf VII 1.4 TSI 125 DSG7 Carat",
            description="Garage Exemple, Nantes (44000). 2016, 121 000 km, essence, DSG7, 125 ch. 9 600 €"),
    Annonce(plateforme="exemple", identifiant="demo5", collecte_via="test",
            titre="[EXEMPLE FICTIF] Toyota Auris 1.2 T 116 ch",
            description="Particulier, Caen (14000). 2016, 70 000 km, essence, manuelle. 8 000 €"),
]


def _comparables_fictifs(s) -> None:
    """Injecte des comparables FICTIFS en mémoire pour illustrer le calcul de cote."""
    rnd = random.Random(42)
    base = {"mazda3": (9300, "mazda"), "308": (9000, "peugeot"), "golf": (10500, "volkswagen")}
    for modele, (prix, marque) in base.items():
        for i in range(8):
            a = Annonce(plateforme="exemple", identifiant=f"comp-{modele}-{i}", collecte_via="test",
                        titre=f"[COMPARABLE FICTIF] {marque} {modele}",
                        description=f"{2015 + i % 3}, {90_000 + i * 5000} km, essence, "
                                    f"vendeur professionnel, {prix + rnd.randint(-900, 900)} €")
            s.pipeline.analyser(a)


def main() -> None:
    s = assembler(get_settings(), db_path=":memory:")
    _comparables_fictifs(s)
    for a in EXEMPLES:
        r = s.pipeline.analyser(a)
        texte = unescape(re.sub(r"<[^>]+>", "", fiche_annonce(r.analyse)))
        print("=" * 100)
        print(texte)
    print("=" * 100)
    print("Toutes les annonces ci-dessus sont FICTIVES et servent uniquement à la démonstration.")


if __name__ == "__main__":
    main()
