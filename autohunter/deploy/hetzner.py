"""Création idempotente du VPS AutoHunter chez Hetzner Cloud (API officielle).

Exécuté par le workflow GitHub « Déployer AutoHunter ». Variables d'environnement :
  HCLOUD_TOKEN (obligatoire) et les secrets de l'application (voir ENV_APP).
Actions :
  python hetzner.py plan       -> affiche ce qui serait créé et le coût, ne crée rien
  python hetzner.py deployer   -> crée pare-feu, volume et serveur s'ils n'existent pas
  python hetzner.py recreer    -> recrée le serveur (nouveaux secrets), en conservant le volume de données
  python hetzner.py statut     -> état du serveur
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

API = "https://api.hetzner.cloud/v1"
NOM = "autohunter"
LABELS = {"app": "autohunter"}
ENV_APP = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_PAIRING_CODE", "TELEGRAM_OWNER_ID", "ANTHROPIC_API_KEY",
           "IMAP_HOST", "IMAP_PORT", "IMAP_USER", "IMAP_PASSWORD", "IMAP_FOLDER", "HEALTHCHECK_URL", "LOG_LEVEL"]
TAILLE_VOLUME_GO = 10


def appel(methode: str, chemin: str, corps: dict | None = None) -> dict:
    req = urllib.request.Request(
        API + chemin, method=methode,
        data=json.dumps(corps).encode() if corps is not None else None,
        headers={"Authorization": f"Bearer {os.environ['HCLOUD_TOKEN']}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            contenu = r.read()
            return json.loads(contenu) if contenu else {}
    except urllib.error.HTTPError as e:
        raise SystemExit(f"Erreur API Hetzner {e.code} sur {methode} {chemin} : {e.read().decode()[:500]}") from e


def trouver(ressource: str) -> dict | None:
    items = appel("GET", f"/{ressource}?label_selector=app%3Dautohunter").get(ressource, [])
    return items[0] if items else None


def choisir_type(localisation: str) -> tuple[dict, float]:
    """Le type de serveur le moins cher avec au moins 2 vCPU et 4 Go de RAM, disponible ici."""
    types = appel("GET", "/server_types?per_page=50")["server_types"]
    candidats = []
    for t in types:
        if t.get("deprecation") or t["cores"] < 2 or t["memory"] < 4 or t["architecture"] != "x86":
            continue
        prix = next((p for p in t["prices"] if p["location"] == localisation), None)
        if prix:
            candidats.append((float(prix["price_monthly"]["gross"]), t))
    if not candidats:
        raise SystemExit(f"Aucun type de serveur adapté disponible à {localisation}.")
    prix, t = min(candidats, key=lambda x: x[0])
    return t, prix


def prix_volume(localisation: str) -> float | None:
    try:
        p = appel("GET", "/pricing")["pricing"]["volume"]["price_per_gb_month"]["gross"]
        return float(p) * TAILLE_VOLUME_GO
    except (KeyError, SystemExit):
        return None


def user_data(depot: str, branche: str) -> str:
    gabarit = (Path(__file__).parent / "cloud-init.yaml.tmpl").read_text()
    lignes = []
    for cle in ENV_APP:
        v = os.environ.get(cle, "").strip()
        if v:
            if "\n" in v:
                raise SystemExit(f"Le secret {cle} contient un retour à la ligne : refusé.")
            lignes.append(f"{cle}={v}")
    if os.environ.get("IMAP_USER", "").lower().endswith("@gmail.com") and not os.environ.get("IMAP_HOST"):
        lignes.append("IMAP_HOST=imap.gmail.com")
    manquants = [c for c in ("TELEGRAM_BOT_TOKEN",) if not os.environ.get(c)]
    if manquants:
        raise SystemExit("Secrets manquants : " + ", ".join(manquants))
    env = "\n      ".join(lignes)
    return (gabarit.replace("__ENV_FILE__", env).replace("__BRANCH__", branche).replace("__REPO__", depot))


def plan(localisation: str) -> None:
    t, prix = choisir_type(localisation)
    pv = prix_volume(localisation)
    print(f"Serveur : {t['name']} ({t['cores']} vCPU, {t['memory']} Go) à {localisation} : {prix:.2f} €/mois TTC")
    print(f"Volume de données {TAILLE_VOLUME_GO} Go : " + (f"{pv:.2f} €/mois TTC" if pv else "prix non disponible"))
    total = prix + (pv or 0)
    print(f"Total estimé : {total:.2f} €/mois TTC (hors IA)")
    print(f"Serveur existant : {'oui' if trouver('servers') else 'non'}")


def deployer(localisation: str, depot: str, branche: str, recreer: bool = False) -> None:
    serveur = trouver("servers")
    if serveur and not recreer:
        print(f"Le serveur existe déjà ({serveur['name']}, {serveur['status']}). Rien à faire.")
        print("Les mises à jour de code sont appliquées automatiquement toutes les 15 minutes.")
        return
    if serveur and recreer:
        print("Suppression de l'ancien serveur (le volume de données est conservé)…")
        appel("DELETE", f"/servers/{serveur['id']}")
        time.sleep(20)

    pare_feu = trouver("firewalls") or appel("POST", "/firewalls", {
        "name": NOM, "labels": LABELS, "rules": [],  # aucune règle entrante = tout entrant bloqué
    })["firewall"]
    volume = trouver("volumes")
    if volume is None:
        volume = appel("POST", "/volumes", {"name": f"{NOM}-donnees", "size": TAILLE_VOLUME_GO,
                                            "location": localisation, "format": "ext4", "labels": LABELS})["volume"]
        time.sleep(5)
    localisation = volume["location"]["name"]
    t, prix = choisir_type(localisation)
    r = appel("POST", "/servers", {
        "name": NOM, "server_type": t["name"], "image": "ubuntu-24.04", "location": localisation,
        "labels": LABELS, "user_data": user_data(depot, branche), "volumes": [volume["id"]], "automount": True,
        "firewalls": [{"firewall": pare_feu["id"]}], "start_after_create": True,
        "public_net": {"enable_ipv4": True, "enable_ipv6": True},
    })
    s = r["server"]
    print(f"Serveur créé : {s['name']} ({t['name']}, {prix:.2f} €/mois TTC) à {localisation}.")
    print("Installation automatique en cours (5 à 10 minutes), puis le bot démarre.")


def statut() -> None:
    s = trouver("servers")
    if not s:
        print("Aucun serveur AutoHunter.")
        return
    print(f"{s['name']} : {s['status']} · type {s['server_type']['name']} · créé le {s['created']}")


def main() -> None:
    action = sys.argv[1] if len(sys.argv) > 1 else "plan"
    localisation = os.environ.get("HCLOUD_LOCATION", "nbg1")
    depot = os.environ.get("DEPOT_GIT", "https://github.com/kinsanz/mes-videos.git")
    branche = os.environ.get("BRANCHE_DEPLOIEMENT", "main")
    if action == "plan":
        plan(localisation)
    elif action == "deployer":
        deployer(localisation, depot, branche)
    elif action == "recreer":
        deployer(localisation, depot, branche, recreer=True)
    elif action == "statut":
        statut()
    else:
        raise SystemExit(__doc__)


if __name__ == "__main__":
    main()
