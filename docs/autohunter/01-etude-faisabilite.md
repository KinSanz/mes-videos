# AutoHunter — Étude de faisabilité, architecture et plan de développement

> Version 1 — 10 décembre 2026
> Statut : **étude préalable, aucun code écrit**. Les points marqués « À VÉRIFIER (Phase 0) » n'ont pas pu être confirmés pendant l'étude et doivent l'être sur le terrain avant de coder.

---

## 0. Synthèse en une page

| Question | Réponse courte |
|---|---|
| Peut-on collecter les annonces automatiquement ? | **Oui, mais pas par scraping des moteurs de recherche** si l'on veut respecter les CGU. La voie conforme et robuste consiste à **s'abonner aux alertes e-mail natives** des plateformes (Leboncoin, La Centrale, AutoScout24, ParuVendu…) et à les lire par IMAP. |
| Existe-t-il une API officielle de consultation ? | **Non** pour Leboncoin et La Centrale côté acheteur. AutoScout24 a une API officielle, mais elle est **réservée aux vendeurs** (gestion de leurs propres annonces) et documentée sur le portail suisse. |
| Les bibliothèques GitHub (`lbc`, etc.) sont-elles utilisables ? | Techniquement oui, mais elles contreviennent aux CGU, sont bloquées régulièrement par DataDome, et demandent des proxies résidentiels pour durer. **Non retenues comme source principale.** |
| Claude Code Cloud peut-il héberger le bot 24h/24 ? | **Non.** Les sessions sont éphémères (conteneur récupéré après inactivité), les routines ont une granularité minimale d'une heure, et le réseau est filtré par liste blanche (constaté pendant cette étude). Parfait pour **développer**, pas pour **exploiter**. |
| Hébergement recommandé | Un **VPS à ~4–6 € HT/mois** (Hetzner CX23 ou OVH VPS-1) avec Docker Compose. |
| Coût mensuel estimé | **≈ 6 à 30 €/mois** selon le modèle IA retenu pour l'analyse approfondie (détail §6). |
| Durée de développement réaliste | **6 à 9 semaines** à temps partiel pour une version 1.0 exploitable au quotidien (plan §8). |
| Principal risque | Le contenu exact des e-mails d'alerte (champs, photos, délai) conditionne la richesse de l'analyse automatique → **Phase 0 de validation terrain obligatoire**. |

---

## 1. Étude de faisabilité de la collecte

### 1.1 Cadre juridique et contractuel (France)

C'est le facteur qui dimensionne toute l'architecture, d'où sa place en tête.

1. **CGU et robots.txt de Leboncoin** : ils interdisent l'usage de robots, spiders ou tout moyen automatique pour récupérer ou indexer tout ou partie du site sans autorisation expresse de LBC France. Le robots.txt l'indique lui-même (« It's forbidden to use search robots or other automatic methods to access Leboncoin.fr »).
2. **Droit *sui generis* du producteur de base de données** (art. L341-1 et suivants du CPI). La jurisprudence française est constante et défavorable au scraping d'annonces :
   - TGI Paris, 1er sept. 2017, *LBC France c/ Entreparticuliers.com* : 70 000 € de dommages et intérêts ;
   - CA Paris, 2 févr. 2021, n° 17/17688 : le but poursuivi par l'extracteur est sans incidence ;
   - Cass. 1re civ., 5 oct. 2022, n° 21-16.307 : une sous-base (ex. catégorie) peut être protégée de façon autonome ;
   - arrêt de la Cour de cassation *La Centrale c/ ADS4ALL*, qui consolide cette position ;
   - CA Versailles, 16 déc. 2025 : scraping d'annonces immobilières sans accord = atteinte au droit du producteur.
3. **Exception d'usage privé** : l'art. L342-3 CPI autorise l'extraction d'une partie **non substantielle** par un utilisateur légitime, mais l'art. L342-2 interdit l'extraction **répétée et systématique** de parties non substantielles. Une surveillance 24h/24 est par nature répétée et systématique. L'usage personnel réduit fortement le risque pratique (aucune revente, aucun préjudice commercial), mais **ne rend pas l'activité conforme aux CGU**.
4. **Contourner une protection anti-bot** (DataDome chez Leboncoin, également présent chez La Centrale d'après les éditeurs de scrapers) ajoute un risque : on passe d'une lecture de pages publiques à un contournement délibéré d'une mesure technique.

**Conclusion juridique** : votre contrainte « respect des conditions d'utilisation des plateformes » **exclut** le scraping des pages de recherche et le contournement anti-bot, y compris via un prestataire (Apify, ScrapingBee…). Sous-traiter le scraping ne transfère pas la conformité. *(Ceci n'est pas un avis juridique.)*

### 1.2 Inventaire des méthodes de collecte

| # | Méthode | Conformité CGU | Fiabilité technique | Richesse des données | Coût | Verdict |
|---|---|---|---|---|---|---|
| A | **Alertes e-mail natives** des plateformes → boîte dédiée → lecture IMAP | ✅ Usage prévu du service | ✅ Très stable (e-mails transactionnels) | 🟡 Titre, prix, lien, souvent 1 photo, parfois km/année — **À VÉRIFIER (Phase 0)** | Gratuit | **Source principale** |
| B | **Soumission manuelle** au bot : URL, texte copié, captures/photos transférées | ✅ C'est vous qui consultez | ✅ | ✅ Complète si vous transférez le contenu | Gratuit | **Source complémentaire, toujours disponible** |
| C | Récupération **ponctuelle** de la page détail d'une annonce (1 requête, sans contournement, déclenchée par une alerte ou par vous) | 🟠 Zone grise : reste un accès automatisé au sens des CGU | 🟠 Bloquée par DataDome depuis une IP de datacenter selon toute vraisemblance | ✅ Description, photos, caractéristiques | Gratuit | **Option désactivée par défaut**, activable par plateforme dans la configuration, avec arrêt automatique au premier blocage |
| D | Bibliothèques non officielles (`etienne-hd/lbc`, `lbcscraper`, `leboncrevard`) | ❌ | 🟠 403 DataDome fréquents ; le README de `lbc` conseille proxies résidentiels/mobiles | ✅ | Proxies résidentiels : 5–15 €/Go | **Écartée** |
| E | Acteurs Apify / Scrapfly / ScrapingBee (Leboncoin, La Centrale, AutoScout24) | ❌ (CGU de la plateforme source) | 🟡 Variable, maintenance par des tiers, actors dépréciés | ✅ | Ex. La Centrale : à partir de ~0,64 $/1 000 annonces + abonnement | **Écartée** (conformité) |
| F | API officielles | — | — | — | — | **Inexistantes côté acheteur** (AutoScout24 : API vendeurs uniquement, accès sur demande) |
| G | Flux RSS | — | — | — | — | Leboncoin n'en propose plus ; les projets type *AlerteLeboncoin* reposaient sur du scraping |

### 1.3 Plateformes ciblées (vendeurs professionnels, France)

| Plateforme | Alertes e-mail | Filtre « pro » | Pertinence pour vos critères |
|---|---|---|---|
| **Leboncoin** | Oui (recherches sauvegardées, e-mail/push) | Oui (filtre type de vendeur) | Très forte (volume n°1) |
| **La Centrale** | Oui (FAQ officielle : « Mes recherches » → alerte e-mail) | Majoritairement des pros | Très forte (pros, cote, historique de prix) |
| **AutoScout24.fr** | Oui (recherches sauvegardées) — **À VÉRIFIER** | Oui | Forte |
| **ParuVendu** | Oui (« Mon compte » → « Alertes ») | Oui | Moyenne |
| **Ouest-France Auto** | **À VÉRIFIER** | Majoritairement des pros | Forte en Normandie |
| Sites de marques / réseaux (Spoticar, Renew, Das WeltAuto, Toyota Occasions, Aramisauto…) | Variable — **À VÉRIFIER** | 100 % pros, souvent garantie | Forte (garanties constructeur) |

> L'accès direct à ces sites a été **bloqué par le filtrage réseau de la session cloud** pendant l'étude : les robots.txt et le contenu réel des e-mails n'ont pas pu être inspectés. Ils le seront en Phase 0, depuis votre navigateur et votre boîte dédiée.

### 1.4 Stratégie de collecte retenue

```
Plateformes ──(alertes e-mail natives, 1 recherche par profil)──► Boîte mail dédiée (Gmail/Proton/Fastmail)
                                                                        │ IMAP (lecture seule, toutes les 2–5 min)
                                                                        ▼
                                             AutoHunter : parseur spécifique par plateforme
                                                                        │
                    ┌───────────────────────────────────────────────────┤
                    ▼                                                   ▼
         Annonce "légère" (titre, prix, URL,              [optionnel, désactivé par défaut]
          photo, km/année si présents)                   page détail, 1 requête, sans contournement
                    │
                    ▼
         Pré-score déterministe ─► si prometteuse : notification Telegram
                                    + bouton « Approfondir » : vous transférez description/photos
                                      ou vous activez l'option C pour cette plateforme
```

Plusieurs recherches sauvegardées par plateforme seront créées pour que **le filtrage grossier soit fait par la plateforme elle-même** : budget ≤ 10 000 €, année ≥ 2013, km ≤ 170 000, vendeur pro, boîte manuelle. On garde une marge sur les critères idéaux pour laisser passer les exceptions intéressantes.

Pour les plateformes à fort volume, on crée des recherches séparées par zone (Normandie + départements limitrophes d'une part, national d'autre part), afin de différencier la priorité des notifications.

---

## 2. Solutions existantes étudiées (GitHub et services)

| Projet | Nature | Enseignements | Réutilisable ? |
|---|---|---|---|
| [etienne-hd/lbc](https://github.com/etienne-hd/lbc) (PyPI `lbc`, MIT, ~200★) | Client non officiel de l'API Leboncoin, Python 3.10+ | Recherche par URL Leboncoin, proxies ; la doc reconnaît les 403 DataDome | Non (CGU). Utile pour **comprendre le modèle de données** des annonces |
| [mclbn/leboncrevard](https://github.com/mclbn/leboncrevard) | Scraper personnel qui envoie les nouvelles annonces par e-mail | Pattern « surveillance → notification » | Non |
| AndreMiras/lbcscraper | Scrapy, peu maintenu (dernier push mai 2024) | — | Non |
| seafoox/AlerteLeboncoin | Alertes e-mail/RSS (historique) | Montre que le besoin existe depuis longtemps | Non |
| scrapfly-scrapers / leboncoin-scraper | Exemple lié à un service payant de contournement anti-bot | Confirme la nécessité d'IP résidentielles françaises et d'empreintes navigateur | Non |
| Acteurs Apify La Centrale / Leboncoin / AutoScout24 | Scrapers hébergés | Certains contournent DataDome, d'autres sont dépréciés ; maintenance hors de votre contrôle | Non |

**Constat** : aucun projet open source ne combine identification fine moteur/génération, base de fiabilité sourcée, cote marché et notation personnalisée. La valeur d'AutoHunter est dans **l'analyse**, pas dans la collecte. C'est une raison de plus pour adopter une collecte simple et conforme.

### Briques réutilisables retenues

| Besoin | Bibliothèque |
|---|---|
| Bot Telegram (long polling, boutons inline, albums photo) | `python-telegram-bot` v21+ (asyncio) — alternative : `aiogram` 3 |
| Lecture e-mail | `imap-tools` |
| Parsing HTML des e-mails | `selectolax` (rapide) ou `beautifulsoup4` + `lxml` |
| Modèles et validation | `pydantic` v2, `pydantic-settings` |
| ORM / migrations | `SQLAlchemy` 2.x + `alembic` (SQLite en mode WAL) |
| Planification | `APScheduler` 3.x (AsyncIOScheduler) |
| Journalisation | `structlog` (JSON) |
| Résilience réseau | `httpx` + `tenacity` |
| Doublons photo | `imagehash` (pHash) + `Pillow` |
| Statistiques marché | `numpy`, `scipy` (régression robuste), éventuellement `statsmodels` |
| IA | SDK officiel `anthropic` (sorties structurées, vision, cache de prompt, Batch API) |
| Tests | `pytest`, `pytest-asyncio`, `respx`, fixtures d'e-mails réels anonymisés |

---

## 3. Sources de données pour l'analyse (règle « aucune donnée inventée »)

Chaque affirmation produite par AutoHunter porte **une source et un niveau de confiance**. Sans source, le système dit « inconnu ».

| Domaine | Source | Type | Fiabilité | Notes |
|---|---|---|---|---|
| Fiabilité par modèle et année | **ADAC Pannenstatistik** (annuelle, PDF public) | Statistique (pannes/1 000 véhicules, 2–9 ans) | Élevée mais parc allemand | Les modèles à faible diffusion en Allemagne ne sont pas évalués |
| Fiabilité au contrôle technique | **TÜV Report** (annuel) | Statistique | Élevée | Parc allemand |
| Problèmes connus moteurs | Bulletins constructeurs, rappels, presse spécialisée (Auto Plus, Caradisiac, L'Automobile Magazine), forums spécialisés | Qualitatif | Moyenne à faible selon la source | **Chaque entrée de la base cite ses URL** ; les forums ne comptent qu'en corroboration |
| Rappels de sécurité | RappelConso V2 (data.gouv.fr, API ouverte) — couverture automobile **À VÉRIFIER** ; sinon sites constructeurs | Officiel | Élevée | |
| Historique administratif | **HistoVec** (gratuit, officiel) | Officiel | Élevée | Seul le titulaire peut générer le rapport → **à demander au vendeur pro** ; AutoHunter fournit le message type |
| Prix de marché | **Annonces collectées par AutoHunter** (comparables) | Statistique interne | Croît avec le volume | Médiane et dispersion par modèle/génération/motorisation/année/km, avec régression ; confiance selon la taille de l'échantillon |
| Cotes professionnelles | La Centrale (cote), L'Argus | Payant / CGU | — | Saisie manuelle possible via le bot si vous consultez une cote |

### La base de connaissances moteurs

- Format : fichiers **YAML versionnés dans le dépôt** (relus comme du code) et chargés en base au démarrage.
- Granularité : `constructeur → modèle → génération (code châssis, années) → motorisation (code moteur, cylindrée, puissance, carburant, distribution)`.
- Chaque **problème connu** contient : description, années ou numéros de série concernés, gravité (1–5), coût de réparation indicatif **avec sa source**, symptômes à rechercher, questions à poser au vendeur, liste des sources (URL et date de consultation), niveau de preuve (`officiel` / `statistique` / `presse` / `forum`) et statut `validé_par_humain`.
- **Amorçage** : l'IA peut rédiger des fiches *brouillon* avec recherche web et citations obligatoires. Une fiche n'est utilisée pour noter qu'après votre validation, via une commande Telegram ou une revue Git. Les fiches brouillon apparaissent dans les analyses avec la mention « non validé ».
- **Périmètre initial** : les 40 à 60 motorisations les plus fréquentes dans votre segment (6–10 k€, 110–170 ch, 2013+). La liste sera construite à partir des annonces réellement reçues en Phase 0, pas a priori.

---

## 4. Architecture recommandée

### 4.1 Vue d'ensemble

Un **monolithe modulaire** en Python asyncio, dans un seul conteneur, avec SQLite. C'est le bon calibre pour un outil personnel : un seul processus à surveiller, aucune file de messages, des déploiements triviaux. Les modules communiquent par interfaces Python claires, ce qui permet d'en extraire un plus tard si besoin.

```
┌──────────────────────────────────────── conteneur autohunter ────────────────────────────────────────┐
│                                                                                                         │
│  scheduler (APScheduler) ──► ingestion/                                                                 │
│                               ├─ imap_poller        (lit la boîte, marque les e-mails traités)          │
│                               ├─ parsers/           (leboncoin.py, lacentrale.py, autoscout24.py, ...)   │
│                               ├─ detail_fetcher     (option C, désactivé par défaut, coupe-circuit)      │
│                               └─ manual             (URL, texte, photos reçus par Telegram)              │
│                                       │                                                                 │
│                                       ▼                                                                 │
│  pipeline/ ── normalize ─► identify ─► dedup ─► enrich ─► market ─► reliability ─► vision ─► score      │
│               (unités,     (modèle,    (empreinte  (KB       (comparables (base moteurs) (photos)  (sur   │
│                prix, km)   génération, + pHash)    moteurs)   + cote)                            100) │
│                            moteur)                                                                     │
│                                       │                                                                 │
│                                       ▼                                                                 │
│  notifier/telegram ◄──── bot/ (commandes, boutons, /analyse <url>, /config, /stats, /budget)           │
│                                                                                                         │
│  storage/ (SQLAlchemy + Alembic, SQLite WAL)    ai/ (client Claude, cache, garde-fou budget, Batch)     │
│  config/ (YAML + pydantic, rechargement à chaud)  observability/ (structlog, healthcheck, alertes)       │
└─────────────────────────────────────────────────────────────────────────────────────────────────────────┘
          │ volume /data : autohunter.db, photos en cache, sauvegardes
          ▼
   sauvegarde quotidienne chiffrée → stockage objet (Backblaze B2 / OVH Object Storage, quelques centimes/mois)
```

### 4.2 Arborescence du projet

```
autohunter/
├── pyproject.toml            # dépendances verrouillées (uv ou pip-tools)
├── Dockerfile                # image multi-étapes, utilisateur non-root
├── docker-compose.yml        # restart: unless-stopped, healthcheck, volumes, secrets
├── config/
│   ├── criteria.yaml         # vos critères (budget, puissance, km, pondérations)
│   ├── sources.yaml          # plateformes, adresses d'expéditeurs, options par source
│   ├── scoring.yaml          # pondérations, seuils, malus
│   └── ai.yaml               # modèles par tâche, budget mensuel, nb max de photos
├── knowledge/
│   ├── engines/*.yaml        # base moteurs sourcée
│   └── models/*.yaml         # générations, codes châssis, motorisations disponibles
├── src/autohunter/
│   ├── ingestion/  pipeline/  knowledge/  market/  vision/  scoring/
│   ├── ai/  bot/  notifier/  storage/  config/  observability/
│   └── main.py
├── migrations/               # alembic
└── tests/
    ├── fixtures/emails/      # vrais e-mails d'alerte anonymisés (Phase 0)
    ├── fixtures/listings/    # jeu de référence annoté par vous
    └── ...
```

### 4.3 Modèle de données (SQLite)

| Table | Rôle | Champs clés |
|---|---|---|
| `raw_message` | Trace de chaque e-mail ou message Telegram reçu | id, source, received_at, hash, payload (compressé), status |
| `listing` | Une annonce, identifiée par plateforme et identifiant externe | platform, external_id, url, title, seller_name, seller_type, location, dept, first_seen, last_seen, status |
| `listing_snapshot` | **Historique de prix** et des champs qui varient | listing_id, seen_at, price, mileage, title_hash |
| `vehicle` | Véhicule physique (regroupe les doublons inter-plateformes) | vin (si connu), fingerprint, make, model, generation, engine_code, fuel, gearbox, power_hp, year, first_reg |
| `photo` | Photos avec empreinte perceptuelle | listing_id, url, local_path, phash, analysed |
| `analysis` | Résultat versionné d'une analyse | listing_id, pipeline_version, subscores (JSON), score, confidence, verdict, sources (JSON), ai_cost |
| `market_sample` | Comparables pour la cote | segment_key, price, mileage, year, observed_at |
| `user_action` | Boutons Telegram | listing_id, action (save/ignore/deep), at |
| `ai_usage` | Suivi des coûts IA | at, task, model, input/output/cache tokens, cost_usd |

### 4.4 Identification du véhicule

1. **Règles déterministes** d'abord : dictionnaires marques/modèles, expressions régulières pour la cylindrée, la puissance, les codes moteur (« 1.2 PureTech 130 », « 1.4 TSI 125 », « 1.5 dCi 110 »…) et les finitions.
2. **Résolution de génération** : modèle + année + indices (phase, « restylée », code châssis) comparés au référentiel `knowledge/models`.
3. **IA en dernier recours** uniquement si l'ambiguïté persiste. L'appel se fait en **sortie structurée**, avec la liste fermée des motorisations possibles du référentiel : l'IA choisit, elle n'invente pas.
4. Chaque champ porte sa **provenance** (`annonce`, `règle`, `IA`, `référentiel`) et une confiance. Si plusieurs moteurs restent possibles, l'analyse le dit et note les deux hypothèses.

### 4.5 Notation sur 100 (paramétrable dans `scoring.yaml`)

**Filtres éliminatoires** (score 0, aucune notification sauf demande) : vendeur non professionnel, prix > 10 000 €, motorisation marquée « à fuir » dans la base validée, VE ou hybride rechargeable si exclus.

| Composante | Poids par défaut | Calcul |
|---|---|---|
| Fiabilité mécanique | **35** | Base moteurs (problèmes connus × gravité × probabilité selon l'année et le km) + stats ADAC/TÜV du modèle |
| Prix vs marché | 20 | Écart à la cote estimée, pondéré par la confiance de la cote |
| Kilométrage et âge | 15 | Courbe centrée sur vos idéaux (< 150 000 km, ≥ 2014) |
| Adéquation au profil | 15 | Puissance 110–170 ch, essence > diesel fiable, manuelle, aptitude autoroute |
| État visuel (photos) | 10 | Dommages, cohérence, usure ; neutre si non analysé |
| Qualité de l'annonce et du vendeur | 5 | Complétude, garantie, entretien mentionné, historique de prix |
| **Malus « suspect »** | jusqu'à −30 | Voir §4.6 |

Le score est toujours accompagné d'une **confiance globale** (faible / moyenne / élevée) calculée à partir de la complétude des données et de la confiance de chaque sous-score. Une annonce à 82/100 en confiance faible est présentée comme telle.

### 4.6 Détection d'annonces suspectes et des bonnes affaires

- Prix inférieur au 10e centile du segment avec confiance de cote suffisante → **bonne affaire potentielle** *ou* suspecte : les deux sont signalés et départagés par les autres indices.
- Incohérences : km/an anormal, compteur visible en photo ≠ km annoncé, année ≠ génération, puissance impossible pour le moteur.
- Mots-clés à risque : « export », « marchand », « sans CT », « moteur HS », « vendu en l'état », « import » non documenté, demande de paiement à distance.
- Photos de stock ou réutilisées (pHash identique sur une autre annonce, autre vendeur ou autre ville).
- Ré-publications fréquentes, baisses de prix successives (signal de négociation, pas forcément négatif).

### 4.7 Analyse visuelle

- Sélection de 4 à 8 photos (extérieur 3/4 avant et arrière, profils, tableau de bord moteur tournant, compteur, intérieur), redimensionnées à environ 1 000 px pour maîtriser le coût.
- Détection : chocs et rayures visibles, écarts de teinte ou d'ajustement entre panneaux, voyants allumés, lecture du compteur, usure du volant, du siège conducteur et des pneus si visibles, traces de fuite si le compartiment moteur est photographié.
- **Limites affichées** : une photo ne prouve rien sur la mécanique ; un défaut non visible n'est pas absent. Le sous-score visuel est plafonné et ne peut pas compenser une mauvaise fiabilité.

### 4.8 Notification Telegram

```
🟢 84/100 · confiance moyenne · BONNE AFFAIRE
Peugeot 308 II (T9) phase 2 · 1.2 PureTech 130 (EB2DTS) · BVM6
2018 · 98 500 km · 8 490 € (−6 % vs cote ≈ 9 050 €, 37 comparables)
Garage Exemple Auto — Caen (14) — pro ✔ · garantie 6 mois mentionnée

✅ Points forts
• Kilométrage cohérent (≈ 12 300 km/an) ; compteur lisible en photo 4 et conforme
⚠️ Points de vigilance
• Courroie de distribution humide : usure prématurée documentée sur ce moteur [source 1, 2]
  → exiger la facture du remplacement ou l'intervalle constructeur révisé
• Prix baissé 2 fois depuis le 28/11 (9 290 → 8 490 €)
❓ Inconnu : historique d'entretien, nombre de propriétaires → demander HistoVec

Sources : [1] … [2] …
[💾 Enregistrer] [🙈 Ignorer] [🔍 Approfondir] [🔗 Annonce]
```

*(Exemple purement illustratif de mise en forme : les données et le diagnostic sont fictifs.)*

**Commandes prévues** : `/analyse <url ou texte>`, `/top`, `/saved`, `/criteria` (affiche et modifie les critères), `/pause`, `/resume`, `/budget`, `/status`, `/kb` (fiches en attente de validation).

### 4.9 Configuration et secrets

- **Critères, pondérations, modèles IA, seuils** : fichiers YAML montés en volume, validés par pydantic au chargement, rechargeables à chaud. Les principaux sont aussi modifiables via Telegram : les changements sont écrits dans une table `config_override`, puis appliqués et journalisés.
- **Secrets** (jeton Telegram, clé API Anthropic, mot de passe d'application IMAP) : fichier `.env` en dehors du dépôt avec droits 600, ou mieux, **Docker secrets** montés dans `/run/secrets`. Ils ne sont jamais journalisés (filtre structlog) ni versionnés (`.gitignore` et hook pre-commit `detect-secrets`).
- Le bot **n'obéit qu'à votre `chat_id`** (liste blanche) ; les autres messages sont ignorés et journalisés.

### 4.10 Fiabilité d'exploitation

- `restart: unless-stopped` et `healthcheck` Docker. Le healthcheck vérifie que la dernière lecture IMAP a moins de 15 minutes et que la base est accessible.
- **Surveillance externe gratuite** : un ping à chaque cycle vers Healthchecks.io (offre gratuite). Si le ping manque, vous recevez un e-mail ou un message Telegram depuis un service tiers, donc même si le VPS est tombé.
- **Alertes internes** sur Telegram : parseur qui échoue sur un nouveau format d'e-mail (l'e-mail brut est conservé pour corriger et rejouer), budget IA à 80 %, coupe-circuit de l'option C déclenché.
- **Idempotence** : chaque e-mail est identifié par son hash et ne peut pas être traité deux fois ; le pipeline est rejouable (`pipeline_version`).
- **Sauvegardes** : `sqlite3 .backup` quotidien, chiffré (`age`), envoyé vers un stockage objet, avec rétention de 30 jours. Test de restauration documenté.
- **Mises à jour** : image construite par GitHub Actions, déployée sur le VPS par `docker compose pull && up -d`. Pas d'outil d'orchestration superflu.

---

## 5. Hébergement

| Option | 24h/24 | Coût | Avantages | Inconvénients | Verdict |
|---|---|---|---|---|---|
| **Claude Code Cloud** (sessions et routines) | ❌ | Inclus dans l'abonnement Claude | Idéal pour développer, relire, tester | Conteneur éphémère récupéré après inactivité ; routines toutes les heures au mieux ; réseau en liste blanche (leboncoin.fr, lacentrale.fr, autoscout24.fr et apify.com bloqués pendant cette étude) ; pas de processus persistant pour un bot Telegram | **Développement uniquement** |
| **VPS Hetzner** (CX23, ex-CX22 ; 2 vCPU, 4 Go) | ✅ | ≈ 4,35 à 6 € HT/mois selon les sources (hausses tarifaires 2026) | Excellent rapport qualité-prix, API, snapshots | Datacenters en Allemagne ou Finlande (indifférent pour un bot e-mail/Telegram) | **Recommandé** |
| **VPS OVH** (VPS-1 ; 2 vCores, 4 Go) | ✅ | 3,81 € HT/mois (gamme VPS 2027) | Hébergé en France, IPv4 incluse, SLA 99,9 % | Console un peu moins agréable | **Recommandé (alternative française)** |
| PaaS (Fly.io, Railway, Render) | ✅ | 5–15 $/mois + volume persistant | Déploiement git | SQLite sur volume moins naturel, coût supérieur | Possible, non prioritaire |
| Raspberry Pi à domicile | ✅ | ~0 € récurrent | — | Dépend de votre domicile (exclu par votre cahier des charges) | Exclu |

> Les prix VPS proviennent de sources secondaires datées de 2026 et divergent entre elles. Vérifiez le tarif affiché au moment de la commande.

Le bot Telegram fonctionne en **long polling** : aucun port entrant, aucun nom de domaine ni certificat TLS. Le VPS n'expose que SSH (clé uniquement, `fail2ban`, pare-feu `ufw`).

---

## 6. Coûts

### 6.1 IA : stratégie d'optimisation

1. **Le déterministe d'abord** : parsing, identification par règles, filtres éliminatoires, cote statistique et pré-score ne coûtent rien. On estime que 70 à 90 % des annonces s'arrêtent là (à mesurer en Phase 0).
2. **Analyse approfondie (texte + photos) seulement au-dessus d'un seuil de pré-score**, ou sur demande (bouton « Approfondir », `/analyse`).
3. **Cache de prompt** : le prompt système et les fiches moteurs injectées forment un préfixe stable, relu à environ 1/20 du prix.
4. **Batch API (−50 %)** pour les tâches non urgentes : mise à jour de la base de connaissances, ré-analyse nocturne après un changement de pondérations.
5. **Photos redimensionnées** et en nombre plafonné ; une photo d'environ 1 000 × 750 px coûte à peu près 1 000 jetons d'entrée.
6. **Garde-fou budgétaire** : plafond mensuel en dollars dans `ai.yaml`. Au-delà, l'analyse IA est suspendue, la notation déterministe continue et vous êtes prévenu.
7. **Modèle par tâche configurable** dans `ai.yaml`.

### 6.2 Estimation (tarifs API Anthropic publics au 11/2026, à reconfirmer)

Hypothèse d'une analyse approfondie : environ 3 000 jetons de texte et 6 photos (≈ 6 000 jetons) en entrée, environ 3 500 jetons en sortie (raisonnement compris).

| Modèle | Prix entrée / sortie ($/M jetons) | Coût par analyse approfondie (est.) | 5 analyses/jour | 15 analyses/jour |
|---|---|---|---|---|
| Claude Opus 5.5 | 4 / 20 | ≈ 0,11 $ | ≈ 17 $/mois | ≈ 50 $/mois |
| Claude Sonnet 5.5 | 2 / 10 | ≈ 0,05 $ | ≈ 8 $/mois | ≈ 25 $/mois |
| Claude Haiku 5.5 | 0,10 / 0,50 | ≈ 0,003 $ | ≈ 0,5 $/mois | ≈ 1,5 $/mois |

Les tâches légères (désambiguïsation du moteur, extraction structurée d'un e-mail atypique) coûtent une fraction de centime chacune, quel que soit le volume réaliste.

**Choix du modèle** : c'est votre décision, et elle restera modifiable dans `ai.yaml`. Je recommande de **trancher sur des mesures** plutôt qu'a priori. En Phase 6, on passe votre jeu de 30 annonces annotées dans les trois modèles et on compare la qualité des analyses au coût.

### 6.3 Budget mensuel total

| Poste | Coût |
|---|---|
| VPS | 4–7 € TTC |
| Stockage objet (sauvegardes) | < 0,10 € |
| Telegram, Healthchecks.io, boîte e-mail dédiée | 0 € |
| IA | 0,5 à 50 $ selon modèle et volume (cf. 6.2) ; **plafond configurable** |
| **Total réaliste** | **≈ 6 € (Haiku) · ≈ 15 € (Sonnet) · ≈ 25 € (Opus) par mois** pour environ 5 analyses approfondies par jour |

---

## 7. Limitations (à connaître avant de commencer)

1. **Richesse des données automatiques** limitée à ce que contiennent les e-mails d'alerte tant que l'option C est désactivée. Description complète et galerie photo nécessitent l'option C ou votre transfert manuel. → Phase 0 pour mesurer l'écart réel.
2. **Latence** : les alertes e-mail des plateformes peuvent être groupées ou différées (fréquence **À VÉRIFIER**). On ne battra pas un scraper agressif à la seconde près sur une affaire exceptionnelle.
3. **Formats d'e-mails instables** : une refonte côté plateforme casse le parseur. Atténuation : e-mail brut conservé, alerte immédiate, tests sur fixtures réelles, extraction IA de secours.
4. **Fiabilité = statistique, pas diagnostic** : la base dit ce qui est *documenté* pour un moteur, pas l'état de *ce* véhicule. Rien ne remplace un essai, l'historique d'entretien et une inspection.
5. **Cote de marché** peu fiable au démarrage (peu de comparables). Elle s'améliore avec les semaines ; la confiance affichée le reflète.
6. **Base de connaissances** : sa qualité dépend de la validation humaine. Sans validation, les fiches restent « brouillon » et pèsent moins dans la note.
7. **Données ADAC/TÜV** : parc allemand, modèles peu diffusés en Allemagne absents.
8. **Option C** : risque de blocage IP et zone grise contractuelle ; c'est pourquoi elle est désactivée par défaut et coupée automatiquement au premier signe de blocage.
9. **IA** : peut se tromper. Garde-fous : sorties structurées, listes fermées, citations obligatoires, confiance affichée, aucune donnée chiffrée sans provenance.

---

## 8. Plan de développement détaillé

Les durées supposent un travail à temps partiel. Chaque phase se termine par des **critères d'acceptation vérifiables** et un déploiement.

### Phase 0 — Validation terrain (semaine 1) · *bloquante*
- Créer la boîte e-mail dédiée et les recherches sauvegardées avec alertes sur Leboncoin, La Centrale, AutoScout24, ParuVendu et Ouest-France Auto.
- Laisser tourner 7 à 10 jours ; exporter les e-mails reçus (`.eml`).
- Mesurer par plateforme : champs présents, photos, délai entre publication et e-mail, nombre d'annonces par jour, part de doublons.
- Constituer le **jeu de référence** : 30 annonces réelles que vous notez vous-même (note et commentaire), qui serviront à calibrer la notation.
- Commander le VPS et créer le bot Telegram (BotFather).
- **Point de décision** : activer ou non l'option C par plateforme ; liste des 40–60 motorisations prioritaires.
- ✅ *Critère* : fixtures `.eml` d'au moins 3 plateformes dans `tests/fixtures`, tableau de mesures rempli.

### Phase 1 — Socle (semaine 2)
- Squelette du projet, `pyproject`, Dockerfile, Compose, configuration pydantic et YAML, structlog, schéma SQLAlchemy et première migration Alembic, CI GitHub Actions (lint `ruff`, types `mypy`, `pytest`).
- Bot Telegram minimal : `/status`, liste blanche du `chat_id`.
- Déploiement sur le VPS, healthcheck, Healthchecks.io, sauvegarde quotidienne.
- ✅ *Critère* : `docker compose up` sur le VPS ; le bot répond ; un `kill` du processus entraîne un redémarrage automatique ; une sauvegarde est restaurée avec succès.

### Phase 2 — Ingestion (semaine 3)
- Lecteur IMAP idempotent, un parseur par plateforme testé sur les fixtures réelles, stockage de `raw_message`, `listing` et `listing_snapshot`.
- Historique de prix, détection de doublons (même plateforme, puis inter-plateformes par empreinte et pHash).
- Commande `/analyse` : accepte URL, texte collé et photos.
- Notification « brute » des nouvelles annonces (sans note).
- ✅ *Critère* : 100 % des fixtures parsées ; un e-mail rejoué ne crée aucun doublon ; une baisse de prix est détectée et historisée.

### Phase 3 — Identification véhicule (semaine 4)
- Référentiel `knowledge/models` pour les motorisations prioritaires ; règles d'extraction ; repli IA en sortie structurée sur liste fermée.
- ✅ *Critère* : ≥ 90 % des annonces du jeu de référence identifiées correctement jusqu'à la motorisation (vérifié par vous) ; les cas ambigus sont signalés, jamais inventés.

### Phase 4 — Base de connaissances moteurs (semaines 4–5, en continu ensuite)
- Schéma YAML, validateur (source obligatoire), outil d'amorçage IA avec citations, workflow de validation via `/kb`.
- ✅ *Critère* : fiches validées pour les 20 premières motorisations ; aucune fiche sans source ne se charge.

### Phase 5 — Cote de marché (semaine 5)
- Segmentation, médiane robuste, régression prix ~ âge + km par segment, intervalle de confiance, repli hiérarchique (motorisation → génération → modèle) quand l'échantillon est trop petit.
- ✅ *Critère* : chaque cote affiche sa taille d'échantillon et son niveau ; erreur médiane mesurée sur les annonces observées.

### Phase 6 — Notation, suspicion, IA approfondie (semaine 6)
- Moteur de notation configurable, règles de suspicion, analyse approfondie (texte et fiches injectées), garde-fou budgétaire, suivi des coûts.
- Comparaison des 3 modèles sur le jeu de référence → choix du modèle par tâche.
- ✅ *Critère* : corrélation entre la note AutoHunter et votre note sur le jeu de référence (objectif : Spearman ≥ 0,7) ; coût mensuel projeté inférieur au plafond choisi.

### Phase 7 — Vision (semaine 7)
- Sélection et redimensionnement des photos, analyse structurée, lecture du compteur, plafonnement du sous-score.
- ✅ *Critère* : sur 20 annonces, aucun défaut affirmé sans être visible sur la photo citée (vérification manuelle).

### Phase 8 — Notifications enrichies et interactions (semaine 8)
- Message final (album photo et fiche), boutons Enregistrer, Ignorer et Approfondir, `/top`, `/saved`, `/criteria`, `/pause`, `/budget`, résumé quotidien optionnel.
- ✅ *Critère* : parcours complet sur 1 semaine d'usage réel sans intervention technique.

### Phase 9 — Durcissement et exploitation (semaine 9)
- Tests de non-régression (rejeu des e-mails historiques après chaque modification), documentation d'exploitation, procédure de restauration, revue sécurité (secrets, ports, dépendances avec `pip-audit`).
- ✅ *Critère* : 14 jours consécutifs sans perte de message ni redémarrage manuel.

### Après la v1.0 (pistes)
- Passage à PostgreSQL si le volume le justifie (peu probable pour un usage personnel).
- Tableau de bord web en lecture seule (historique des prix, cote par segment).
- Génération automatique des questions à poser au vendeur et du message type de demande HistoVec.

---

## 9. Décisions attendues de votre part

1. **Option C** (lecture ponctuelle de la page détail) : la laisser **désactivée** (conformité stricte, recommandé) ou l'autoriser pour certaines plateformes, en connaissance du risque contractuel ? *(Décision définitive après la Phase 0.)*
2. **Hébergeur** : Hetzner ou OVH (France) ?
3. **Plafond mensuel IA** souhaité (par ex. 10 €, 25 €, 50 €) ? Il déterminera le modèle utilisé pour l'analyse approfondie après la comparaison de la Phase 6.
4. **Fournisseur de la boîte e-mail dédiée** : Gmail (mot de passe d'application IMAP, gratuit) ou Fastmail/Proton (payant, plus respectueux de la vie privée) ?

---

## Sources consultées

- Client `lbc` : https://github.com/etienne-hd/lbc · https://pypi.org/project/lbc
- leboncrevard : https://github.com/mclbn/leboncrevard
- DataDome × Leboncoin : https://datadome.co/customers-stories/how-leboncoin-blocks-millions-of-malicious-requests-every-day/
- Scrapfly, scraping Leboncoin (exigences anti-bot) : https://scrapfly.io/blog/how-to-scrape-leboncoin-marketplace-real-estate/
- Acteurs Apify Leboncoin / La Centrale / AutoScout24 : https://apify.com/memo23/lacentrale-scraper · https://apify.com/muhammetakkurtt/lacentrale-scraper · https://apify.com/crawloop/leboncoin-scraper
- API officielle AutoScout24 (vendeurs) : https://developers.autoscout24.ch/api-docs/api-reference.html
- CGU / robots.txt Leboncoin (via sources secondaires) : https://www.leboncoin.fr/dc/cgu · https://www.leboncoin.fr/robots.txt · https://macmyths.com/how-to-scrape-leboncoin-fr-in-2026-rules-risks-and-authorized-options/
- Jurisprudence : https://cms.law/en/fra/news-information/arret-leboncoin-web-scraping-droit-sui-generis-sur-les-bases-de-donnees · https://www.dsavocats.com/mailing/webscraping-non-autorise-leboncoin-jousset-gravereaux-archimag-21-04-2021.pdf · https://www.dalloz-actualite.fr/document/civ-1re-5-oct-2022-fs-b-n-21-16307 · https://www.labase-lextenso.fr/l-essentiel-droit-de-la-propriete-intellectuelle/2026-n1/la-cour-de-cassation-conforte-le-droit-du-producteur-de-base-de-donnees-DPI203m5 · https://monimmeuble.com/actualite/scraping-dannonces-immobilieres-la-justice-divise-la-french-tech
- Alertes La Centrale : https://www.lacentrale.fr/faq/creer-une-alerte-nouvelles-annonces · ParuVendu : https://www.paruvendu.fr/aide/comment-creer-alerte-email-28/
- HistoVec : https://www.service-public.gouv.fr/particuliers/vosdroits/R52957
- ADAC Pannenstatistik : https://www.adac.de/rund-ums-fahrzeug/unfall/adac-pannenstatistik/
- RappelConso V2 : https://www.data.gouv.fr/fr/datasets/rappelconso-v2-rappels-de-produits/
- Hetzner (tarifs 2026, sources secondaires) : https://betterstack.com/community/guides/web-servers/hetzner-cloud-review/ · https://findstack.com/resources/hetzner-price-increase-2026
- OVH VPS : https://www.ovhcloud.com/fr/vps/cheap-vps/ · https://blog.ovhcloud.com/vps-2027/
- Tarifs API Anthropic : documentation officielle (platform.claude.com), état au 11/2026
