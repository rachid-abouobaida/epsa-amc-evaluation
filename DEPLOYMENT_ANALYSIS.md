# Analyse de déploiement — EPSA AMC / EalIA

Date : 1er décembre 2026

## 1. Verdict

Le frontend est **prêt techniquement** (typecheck et build de production OK).
Le backend est **fonctionnel en développement**, mais l’ensemble n’est **pas
déployable tel quel sur Internet** : l’API n’a aucune authentification, l’image
backend n’embarque pas le code source et la configuration Compose est orientée
développement.

**Recommandation** : déploiement POC contrôlé (accès restreint, données de
démonstration), pas de mise en production publique avant correction des points
P0 ci-dessous.

> **Mise à jour — 1er décembre 2026** : un POC contrôlé a été déployé sur
> `https://amc.epsa-agadir.com`, derrière une authentification HTTP Caddy.
> Les corrections de l’image backend, du mode production et de la limitation
> des ressources ont été appliquées. Voir la section 9.

---

## 2. Architecture

| Service | Technologie | Port interne | Port exposé aujourd’hui |
|---|---|---|---|
| Frontend | Next.js 16 + Ant Design 6 | 6767 | 6767 |
| Backend | Node 20 + Express + AMC + LaTeX | 4000 | 4000 |
| Worker | Node + BullMQ + AMC | — | — |
| Base | PostgreSQL 16 + pgvector | 5432 | 5432 |
| Queue | Redis 7 | 6379 | 6379 |
| RAG (option) | Ollama | 11434 | 11434 |

Volumes persistants : `postgres_data`, `amc_projects`, `amc_uploads`,
`amc_storage`.

---

## 3. Ce qui fonctionne

- Frontend : `pnpm install`, `pnpm typecheck` et `pnpm build` passent.
- Backend : les 23 fichiers JavaScript passent `node --check`.
- Healthcheck backend : `GET /api/health` vérifie PostgreSQL.
- Workflow AMC complet : préparation, impression, scan, analyse, notes,
  exports, mode asynchrone BullMQ.
- Build frontend en mode standalone, image non-root.
- Reverse proxy Caddy déjà en place sur le serveur pour les autres applications.

---

## 4. Points bloquants (P0) avant un déploiement public

### 4.1 Aucune authentification côté API

- Le backend n’a **aucun middleware d’authentification** : toutes les routes
  `/api/**` sont accessibles sans jeton.
- `JWT_SECRET` est déclaré mais inutilisé.
- Le frontend possède un loginOIDC/démo, mais le backend ne vérifie pas le jeton
  transmis par le BFF.
- `cors()` est ouvert à toutes les origines.

**Conséquence** : toute personne connaissant l’URL peut créer/modifier des
examens, importer des copies, lancer des traitements et télécharger des
résultats.

**Correction** : valider un JWT OIDC (JWKS) côté backend, appliquer des rôles,
limiter CORS au domaine public, ou déployer derrière un accès privé
(VPN / IP allowlist / basic auth Caddy) sans données réelles.

### 4.2 Image backend incomplète

Le `backend/Dockerfile` copie `package.json` et `node_modules`, mais **pas
`backend/src`**. En développement, Compose monte `./backend/src` dans le
conteneur. Sans ce montage, l’image ne peut pas démarrer.

**Correction** : ajouter `COPY src ./src` (et les scripts éventuels), passer le
`CMD` à `npm start`, puis builder l’image de production.

### 4.3 Configuration orientée développement

- `NODE_ENV: development`
- montage du code source et de `package.json` en volume
- commande par défaut `npm run dev` (nodemon)
- secrets par défaut : `amc_secret`, `supersecretjwt`
- PostgreSQL, Redis et backend publiés directement sur l’hôte

**Correction** : override Compose de production, secrets forts, suppression des
ports DB/Redis/backend, code figé dans l’image.

### 4.4 Scanner réseau

`SCANNER_IP=192.168.130.97` et `SCANNER_HOST_DIR=/home/develop/scanner` sont des
valeurs locales. Le serveur cloud ne peut pas joindre ce réseau privé sans VPN,
et le répertoire n’existe probablement pas.

**Conséquence** : l’import automatique depuis le scanner ne fonctionnera pas en
l’état. L’upload manuel de scans reste possible.

---

## 5. Risques importants (P1)

- **Sauvegardes absentes** : quatre volumes critiques sans politique de backup.
- **Migrations non versionnées** : le backend exécute des `ALTER TABLE` au
  démarrage ; les scripts SQL ne s’exécutent qu’à la création du volume.
- **Redis non persistant** (`--save "" --appendonly no`) : les jobs en attente
  sont perdus au redémarrage.
- **Pas de healthcheck** pour backend/frontend dans Compose, ni de condition
  `service_healthy` sur le frontend.
- **Pas de rotation des logs** ni de limites pour backend/DB/frontend.
- **`backend/package-lock.json` ignoré par Git** : build non reproductible.
- **Documentation partiellement obsolète** : le README décrit encore un
  frontend Vue/Vite alors que le frontend est Next.js.
- **Pas de tests backend** ni de tests E2E couvrant le workflow AMC complet.
- **Uploads** : limites par fichier présentes, mais pas de quotas globaux ni de
  contrôle de type MIME approfondi.
- **RAG/Ollama** : à ne pas activer sur le serveur actuel (voir ressources).

---

## 6. Ressources serveur

Serveur cible actuel :

- 6 vCPU
- 11 Go de RAM
- 175 Go libres

Le worker AMC est limité à **4 CPU / 8 Go** dans Compose. Avec PostgreSQL,
Redis, backend, frontend et les pics LaTeX/OpenCV, la consommation peut dépasser
la RAM disponible. Le build de l’image backend (TeX Live complet + OpenCV)
nécessite plusieurs Go et un temps de build important.

**Recommandation** :

- un seul worker, `AMC_WORKER_MEM_LIMIT=4g`, `AMC_STAGE_WORKER_CONCURRENCY=1`,
  `AMC_BATCH_SIZE=50`, `AMC_SCAN_BATCH_SIZE=25` ;
- pas d’Ollama local ; utiliser Groq ou un service externe ;
- prévoir 16 Go de RAM si les lots de scans sont importants ;
- surveiller l’espace disque des volumes `amc_projects` et `amc_storage`.

---

## 7. Plan de déploiement proposé

### Option A — POC contrôlé (recommandée)

1. Corriger le Dockerfile backend (`COPY src`, `npm start`).
2. Créer un `docker-compose.prod.yml` :
   - `NODE_ENV=production`, pas de montages de code ;
   - suppression des ports 5432, 6379, 4000, 6767 sur l’hôte ;
   - secrets via `.env` ;
   - healthchecks et limites mémoire.
3. Déployer sur `amc.epsa-agadir.com` derrière Caddy avec **basic auth ou IP
   allowlist**.
4. Garder `NEXT_PUBLIC_DEMO_MODE=true` uniquement si l’accès est restreint.
5. Tester : santé API, création d’examen, import candidats/questions,
   préparation, impression PDF, import de scans, analyse, résultats.
6. Sauvegarder les quatre volumes.

### Option B — Production publique

En plus de l’option A :

1. Configurer OIDC et valider les jetons côté backend.
2. Ajouter rôles/permissions et audit.
3. Mettre en place sauvegardes PostgreSQL + stockage scans.
4. Ajouter rate limiting, quotas, rotation des logs, supervision.
5. Connecter le scanner via VPN ou passer à l’upload manuel.
6. Tester la montée en charge des workers et le parcours complet.

---

## 8. Décision

- **Déploiement POC derrière accès restreint** : possible rapidement après
  correction du Dockerfile backend et de la configuration Compose.
- **Déploiement public** : à reporter jusqu’à l’ajout de l’authentification
  backend et de la sécurisation des données.


---

## 9. État du déploiement POC

Déployé sur le serveur existant :

- URL : `https://amc.epsa-agadir.com`
- Accès protégé par **basic auth Caddy** ;
- login applicatif de démonstration ;
- frontend, backend, worker, PostgreSQL et Redis sur le réseau Docker interne ;
- base PostgreSQL initialisée, healthcheck API OK ;
- compilation LaTeX/AMC testée avec un examen de validation.

### Optimisations appliquées

| Service | Limite mémoire | CPU |
|---|---:|---:|
| PostgreSQL | 512 Mo | 0,75 |
| Redis | 256 Mo | 0,25 |
| Backend | 1 Go | 1,0 |
| Worker AMC | 3 Go | 1,5 |
| Frontend | 384 Mo | 0,5 |

- lots AMC réduits à 25 dossiers / 10 scans ;
- concurrence worker à 1 ;
- cache de build Docker nettoyé (≈ 20 Go libérés) ;
- logs Docker limités et rotationnés ;
- Redis avec limite mémoire et persistance AOF.

### Reste à faire avant production publique

- authentification et autorisation réelles côté API ;
- sauvegardes automatiques des volumes ;
- connectivité scanner/VPN ;
- supervision et alertes.
