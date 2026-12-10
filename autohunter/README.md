# AutoHunter

Assistant personnel qui repère, analyse et note des annonces de voitures d'occasion, et qui se pilote
entièrement depuis Telegram.

## Fonctionnement

```
Alertes e-mail des plateformes ─► boîte dédiée (IMAP) ─► AutoHunter ─► Telegram
Lien / texte / captures envoyés au bot ─────────────────►     │
                                                              ├─ extraction des caractéristiques (sans invention)
                                                              ├─ identification modèle / génération / moteur
                                                              ├─ fiabilité : base sourcée + veto mécanique
                                                              ├─ cote : annonces similaires réellement collectées
                                                              ├─ indices suspects, doublons, historique de prix
                                                              ├─ note /100 + niveau de confiance
                                                              └─ analyse approfondie IA (photos, cohérence), budget plafonné
```

Chaque information affichée porte un statut : **vérifié**, **déclaré par le vendeur**, **estimé** ou
**inconnu**.

### Respect des conditions d'utilisation
- La collecte automatique repose sur les **alertes e-mail natives** des plateformes.
- Une page d'annonce n'est lue que si le `robots.txt` du site l'autorise. Aucun contournement de
  protection n'est tenté (pas de proxy, pas d'imitation de navigateur). Après un blocage, la plateforme
  est mise en pause 24 h.
- Si un site interdit la lecture, le bot demande des captures d'écran ou le texte de l'annonce.

## Commandes Telegram

| Commande | Rôle |
|---|---|
| *lien*, *texte*, *captures* | Analyse une annonce |
| `/top`, `/enregistrees`, `/voir_N` | Consulter |
| `/criteres` | Afficher tous les réglages |
| `/set réglage valeur` | Modifier un réglage, ex. `/set budget 9500`, `/set km 140000`, `/set carburants essence,diesel`, `/set departements 14,50`, `/set seuil 75`, `/set auto non` |
| `/reset réglage` | Revenir à la valeur par défaut |
| `/veto`, `/veto off id`, `/veto on id` | Gérer le veto mécanique |
| `/pause`, `/reprendre` | Suspendre ou relancer les notifications |
| `/budget`, `/statut`, `/diagnostic` | Suivi du service |

## Base de connaissances

- `knowledge/fiabilite.yaml` : fiches de fiabilité (moteurs, boîtes). Chaque problème cite ses sources
  (URL et type). Le chargement échoue si une source manque.
- `knowledge/modeles.yaml` : référentiel des générations, utilisé à titre d'estimation.

## Développement

```
cd autohunter
pip install -e ".[dev]"
pytest                 # tests
autohunter demo        # démonstration hors ligne sur des annonces FICTIVES
```

## Exploitation

- **Hébergement** : VPS Hetzner créé par le workflow GitHub « AutoHunter — déployer sur le VPS ».
  - Aucun port entrant n'est ouvert.
  - Les données sont stockées sur un volume séparé, conservé si le serveur est recréé.
- **Mises à jour** : le serveur applique automatiquement les nouveaux commits de la branche suivie,
  toutes les 15 minutes.
- **Résilience** : redémarrage automatique (`restart: unless-stopped`) et healthcheck Docker.
  - Sauvegarde quotidienne de la base dans le volume, avec 14 jours de rétention.
  - Mises à jour de sécurité automatiques de l'OS.
- **Secrets** : uniquement dans *Settings → Secrets and variables → Actions* du dépôt.

| Secret | Obligatoire | Usage |
|---|---|---|
| `HCLOUD_TOKEN` | oui | Création du serveur Hetzner |
| `TELEGRAM_BOT_TOKEN` | oui | Bot Telegram |
| `ANTHROPIC_API_KEY` | non | Analyse approfondie et lecture de captures |
| `IMAP_USER`, `IMAP_PASSWORD` | non | Boîte dédiée aux alertes (Gmail : mot de passe d'application) |
| `IMAP_HOST` | non | Déduit pour Gmail |
| `TELEGRAM_PAIRING_CODE` | non | Sans code, le premier `/start` dans les 48 h devient propriétaire |
| `HEALTHCHECK_URL` | non | Surveillance externe (healthchecks.io) |
