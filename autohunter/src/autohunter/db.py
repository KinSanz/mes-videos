"""Stockage SQLite : annonces, historique de prix, actions, réglages, coûts IA."""

from __future__ import annotations

import json
import sqlite3
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

SCHEMA_VERSION = 1

MIGRATIONS: list[str] = [
    # v1
    """
    CREATE TABLE IF NOT EXISTS listings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        cle TEXT NOT NULL UNIQUE,          -- plateforme:identifiant ou url normalisée
        plateforme TEXT,
        url TEXT,
        empreinte TEXT,                    -- pour la détection de doublons inter-plateformes
        doublon_de INTEGER REFERENCES listings(id),
        premiere_vue TEXT NOT NULL,
        derniere_vue TEXT NOT NULL,
        annonce TEXT NOT NULL,             -- JSON de l'Annonce
        analyse TEXT,                      -- JSON de l'Analyse
        marque TEXT, modele TEXT, generation TEXT, carburant TEXT,
        annee INTEGER, kilometrage INTEGER, prix INTEGER,
        score INTEGER, verdict TEXT,
        notifie INTEGER NOT NULL DEFAULT 0,
        etat TEXT NOT NULL DEFAULT 'nouveau', -- nouveau | enregistre | ignore
        test INTEGER NOT NULL DEFAULT 0      -- 1 = donnée de test, exclue des cotes
    );
    CREATE INDEX IF NOT EXISTS ix_listings_segment ON listings(marque, modele, carburant, annee);
    CREATE INDEX IF NOT EXISTS ix_listings_empreinte ON listings(empreinte);
    CREATE TABLE IF NOT EXISTS prix_historique (
        listing_id INTEGER NOT NULL REFERENCES listings(id),
        vu_le TEXT NOT NULL,
        prix INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS actions (
        listing_id INTEGER NOT NULL REFERENCES listings(id),
        action TEXT NOT NULL,
        le TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reglages (
        cle TEXT PRIMARY KEY,
        valeur TEXT NOT NULL,
        modifie_le TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ia_usage (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        le TEXT NOT NULL,
        tache TEXT NOT NULL,
        modele TEXT NOT NULL,
        entree INTEGER NOT NULL,
        sortie INTEGER NOT NULL,
        cache_lu INTEGER NOT NULL DEFAULT 0,
        cache_ecrit INTEGER NOT NULL DEFAULT 0,
        cout_usd REAL NOT NULL
    );
    CREATE TABLE IF NOT EXISTS emails_traites (
        message_id TEXT PRIMARY KEY,
        le TEXT NOT NULL,
        annonces INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS kv (
        cle TEXT PRIMARY KEY,
        valeur TEXT NOT NULL
    );
    """,
]


def maintenant() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


class Database:
    """Accès SQLite thread-safe (une connexion, verrou). Suffisant pour un usage personnel."""

    def __init__(self, path: Path | str):
        self.path = str(path)
        if self.path != ":memory:":
            Path(self.path).parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(self.path, check_same_thread=False, isolation_level=None)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.RLock()
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA foreign_keys=ON")
            self._conn.execute("PRAGMA busy_timeout=5000")
        self._migrate()

    def _migrate(self) -> None:
        with self._lock:
            version = self._conn.execute("PRAGMA user_version").fetchone()[0]
            for i, script in enumerate(MIGRATIONS[version:], start=version + 1):
                self._conn.executescript("BEGIN;" + script + f"PRAGMA user_version={i};COMMIT;")

    @contextmanager
    def tx(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            self._conn.execute("BEGIN")
            try:
                yield self._conn
            except Exception:
                self._conn.execute("ROLLBACK")
                raise
            else:
                self._conn.execute("COMMIT")

    def query(self, sql: str, params: tuple | dict = ()) -> list[sqlite3.Row]:
        with self._lock:
            return self._conn.execute(sql, params).fetchall()

    def execute(self, sql: str, params: tuple | dict = ()) -> int:
        with self._lock:
            cur = self._conn.execute(sql, params)
            return cur.lastrowid or 0

    def backup_to(self, dest: Path) -> None:
        dest.parent.mkdir(parents=True, exist_ok=True)
        with self._lock:
            target = sqlite3.connect(str(dest))
            try:
                self._conn.backup(target)
            finally:
                target.close()

    # --- clé/valeur -----------------------------------------------------------------------
    def kv_get(self, cle: str, defaut: Any = None) -> Any:
        rows = self.query("SELECT valeur FROM kv WHERE cle=?", (cle,))
        return json.loads(rows[0]["valeur"]) if rows else defaut

    def kv_set(self, cle: str, valeur: Any) -> None:
        self.execute(
            "INSERT INTO kv(cle, valeur) VALUES(?, ?) ON CONFLICT(cle) DO UPDATE SET valeur=excluded.valeur",
            (cle, json.dumps(valeur, ensure_ascii=False)),
        )

    # --- réglages -------------------------------------------------------------------------
    def reglages(self) -> dict[str, Any]:
        return {r["cle"]: json.loads(r["valeur"]) for r in self.query("SELECT cle, valeur FROM reglages")}

    def reglage_set(self, cle: str, valeur: Any) -> None:
        self.execute(
            "INSERT INTO reglages(cle, valeur, modifie_le) VALUES(?, ?, ?) "
            "ON CONFLICT(cle) DO UPDATE SET valeur=excluded.valeur, modifie_le=excluded.modifie_le",
            (cle, json.dumps(valeur, ensure_ascii=False), maintenant()),
        )

    def reglage_reset(self, cle: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM reglages WHERE cle=?", (cle,))
            return cur.rowcount > 0

    # --- e-mails --------------------------------------------------------------------------
    def email_deja_traite(self, message_id: str) -> bool:
        return bool(self.query("SELECT 1 FROM emails_traites WHERE message_id=?", (message_id,)))

    def email_marquer(self, message_id: str, nb: int) -> None:
        self.execute(
            "INSERT OR IGNORE INTO emails_traites(message_id, le, annonces) VALUES(?, ?, ?)",
            (message_id, maintenant(), nb),
        )

    # --- IA -------------------------------------------------------------------------------
    def ia_enregistrer(self, tache: str, modele: str, entree: int, sortie: int,
                       cache_lu: int, cache_ecrit: int, cout_usd: float) -> None:
        self.execute(
            "INSERT INTO ia_usage(le, tache, modele, entree, sortie, cache_lu, cache_ecrit, cout_usd) "
            "VALUES(?, ?, ?, ?, ?, ?, ?, ?)",
            (maintenant(), tache, modele, entree, sortie, cache_lu, cache_ecrit, cout_usd),
        )

    def ia_depense_mois(self) -> float:
        debut = datetime.now(UTC).strftime("%Y-%m-01")
        rows = self.query("SELECT COALESCE(SUM(cout_usd), 0) AS s FROM ia_usage WHERE le >= ?", (debut,))
        return float(rows[0]["s"])

    def ia_analyses_auto_aujourdhui(self) -> int:
        jour = datetime.now(UTC).strftime("%Y-%m-%d")
        rows = self.query(
            "SELECT COUNT(*) AS n FROM ia_usage WHERE le >= ? AND tache='analyse_auto'", (jour,)
        )
        return int(rows[0]["n"])
