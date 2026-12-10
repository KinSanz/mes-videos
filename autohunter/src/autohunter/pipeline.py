"""Chaîne d'analyse : extraction → identification → fiabilité → cote → note → enregistrement."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from urllib.parse import urlsplit, urlunsplit

from .config import Config
from .db import Database, maintenant
from .extract import completer
from .knowledge import BaseConnaissances
from .market import coter, empreinte
from .models import Analyse, Annonce
from .scoring import noter


def cle_annonce(a: Annonce) -> str:
    if a.identifiant:
        return f"{a.plateforme}:{a.identifiant}"
    if a.url:
        p = urlsplit(a.url)
        return urlunsplit((p.scheme, p.netloc.lower(), p.path.rstrip("/"), "", ""))
    texte = (a.titre or "") + (a.description or "")
    return "texte:" + hashlib.sha256(texte.encode()).hexdigest()[:20]


@dataclass
class Resultat:
    analyse: Analyse
    nouvelle: bool
    baisse_prix: tuple[int, int] | None = None  # (ancien, nouveau)
    doublon_de: int | None = None
    deja_notifiee: bool = False


class Pipeline:
    def __init__(self, db: Database, cfg: Config, kb: BaseConnaissances):
        self.db, self.cfg, self.kb = db, cfg, kb

    def analyser(self, annonce: Annonce, enregistrer: bool = True, test: bool = False) -> Resultat:
        completer(annonce, "annonce")
        ident = self.kb.identifier(annonce)
        if ident.marque.valeur and not annonce.marque:
            annonce.marque = ident.marque.valeur
        problemes = self.kb.problemes(
            annonce, ident,
            veto_desactives=self.cfg["veto.desactives"],
            veto_ajoutes=self.cfg["veto.ajoutes"],
            utiliser_non_valides=self.cfg["veto.utiliser_non_valides"],
        )
        cle = cle_annonce(annonce)
        existant = self.db.query("SELECT * FROM listings WHERE cle=?", (cle,))
        listing_id = existant[0]["id"] if existant else None
        cote = coter(self.db, annonce, ident, exclure_id=listing_id)
        analyse = Analyse(annonce=annonce, identification=ident, problemes=problemes, cote=cote)
        noter(analyse, self.cfg)
        if not enregistrer:
            return Resultat(analyse=analyse, nouvelle=listing_id is None)
        return self._enregistrer(analyse, cle, existant[0] if existant else None, test)

    def _enregistrer(self, analyse: Analyse, cle: str, existant, test: bool) -> Resultat:
        a, ident = analyse.annonce, analyse.identification
        now = maintenant()
        emp = empreinte(a, ident)
        champs = dict(
            plateforme=a.plateforme, url=a.url, empreinte=emp,
            annonce=a.model_dump_json(), marque=ident.marque.valeur, modele=ident.modele.valeur,
            generation=ident.generation.valeur, carburant=a.carburant, annee=a.annee,
            kilometrage=a.kilometrage, prix=a.prix, score=analyse.score, verdict=analyse.verdict,
        )
        baisse = None
        doublon = None
        with self.db.tx() as c:
            if existant is None:
                if emp:
                    row = c.execute(
                        "SELECT id FROM listings WHERE empreinte=? AND doublon_de IS NULL AND cle != ? "
                        "ORDER BY id LIMIT 1", (emp, cle)).fetchone()
                    doublon = row["id"] if row else None
                cur = c.execute(
                    "INSERT INTO listings(cle, plateforme, url, empreinte, doublon_de, premiere_vue, derniere_vue,"
                    " annonce, marque, modele, generation, carburant, annee, kilometrage, prix, score, verdict, test)"
                    " VALUES(:cle,:plateforme,:url,:empreinte,:doublon,:now,:now,:annonce,:marque,:modele,"
                    ":generation,:carburant,:annee,:kilometrage,:prix,:score,:verdict,:test)",
                    dict(champs, cle=cle, doublon=doublon, now=now, test=int(test)),
                )
                listing_id = cur.lastrowid
                deja = False
            else:
                listing_id = existant["id"]
                deja = bool(existant["notifie"])
                doublon = existant["doublon_de"]
                if existant["prix"] and a.prix and a.prix < existant["prix"]:
                    baisse = (existant["prix"], a.prix)
                c.execute(
                    "UPDATE listings SET derniere_vue=:now, annonce=:annonce, marque=:marque, modele=:modele,"
                    " generation=:generation, carburant=:carburant, annee=:annee, kilometrage=:kilometrage,"
                    " prix=:prix, score=:score, verdict=:verdict, empreinte=:empreinte WHERE id=:id",
                    dict(champs, now=now, id=listing_id),
                )
            if a.prix is not None:
                dernier = c.execute(
                    "SELECT prix FROM prix_historique WHERE listing_id=? ORDER BY vu_le DESC, rowid DESC LIMIT 1",
                    (listing_id,)).fetchone()
                if dernier is None or dernier["prix"] != a.prix:
                    c.execute("INSERT INTO prix_historique(listing_id, vu_le, prix) VALUES(?,?,?)",
                              (listing_id, now, a.prix))
            analyse.listing_id = listing_id
            c.execute("UPDATE listings SET analyse=? WHERE id=?", (analyse.model_dump_json(), listing_id))
        return Resultat(analyse=analyse, nouvelle=existant is None, baisse_prix=baisse,
                        doublon_de=doublon, deja_notifiee=deja)

    # ------------------------------------------------------------------ lecture
    def charger(self, listing_id: int) -> Analyse | None:
        rows = self.db.query("SELECT analyse FROM listings WHERE id=?", (listing_id,))
        if not rows or not rows[0]["analyse"]:
            return None
        return Analyse.model_validate_json(rows[0]["analyse"])

    def sauver_analyse(self, analyse: Analyse) -> None:
        if analyse.listing_id:
            self.db.execute("UPDATE listings SET analyse=?, score=?, verdict=? WHERE id=?",
                            (analyse.model_dump_json(), analyse.score, analyse.verdict, analyse.listing_id))

    def historique_prix(self, listing_id: int) -> list[tuple[str, int]]:
        rows = self.db.query("SELECT vu_le, prix FROM prix_historique WHERE listing_id=? ORDER BY vu_le, rowid",
                             (listing_id,))
        return [(r["vu_le"], r["prix"]) for r in rows]

    def marquer_notifiee(self, listing_id: int) -> None:
        self.db.execute("UPDATE listings SET notifie=1 WHERE id=?", (listing_id,))

    def action(self, listing_id: int, action: str) -> None:
        etat = {"save": "enregistre", "ignore": "ignore"}.get(action)
        with self.db.tx() as c:
            c.execute("INSERT INTO actions(listing_id, action, le) VALUES(?,?,?)", (listing_id, action, maintenant()))
            if etat:
                c.execute("UPDATE listings SET etat=? WHERE id=?", (etat, listing_id))

    def doit_notifier(self, r: Resultat) -> bool:
        an = r.analyse
        if r.doublon_de is not None and r.baisse_prix is None:
            return False
        if an.eliminatoire or an.veto:
            return False
        if r.deja_notifiee and r.baisse_prix is None:
            return False
        rows = self.db.query("SELECT etat FROM listings WHERE id=?", (an.listing_id,)) if an.listing_id else []
        if rows and rows[0]["etat"] == "ignore":
            return False
        seuil = self.cfg["notifications.seuil_immediat"]
        if an.score >= seuil:
            return True
        partielle = an.confiance == "faible" and self.cfg["notifications.partielles"]
        return partielle and an.score >= self.cfg["notifications.seuil_minimum"]

    def top(self, limite: int = 10) -> list[dict]:
        rows = self.db.query(
            "SELECT id, score, verdict, annonce FROM listings WHERE test=0 AND doublon_de IS NULL "
            "AND etat != 'ignore' AND derniere_vue >= datetime('now', '-30 days') "
            "ORDER BY score DESC LIMIT ?", (limite,))
        return [dict(id=r["id"], score=r["score"], verdict=r["verdict"], annonce=json.loads(r["annonce"]))
                for r in rows]

    def enregistrees(self) -> list[dict]:
        rows = self.db.query(
            "SELECT id, score, verdict, annonce FROM listings WHERE etat='enregistre' ORDER BY score DESC")
        return [dict(id=r["id"], score=r["score"], verdict=r["verdict"], annonce=json.loads(r["annonce"]))
                for r in rows]
