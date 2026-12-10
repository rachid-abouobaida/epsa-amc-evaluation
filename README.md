# EalIA – Plateforme intelligente d’évaluation automatisée

Environnement de développement conteneurisé pour **Auto Multiple Choice** avec :

| Service | Technologie | Port |
|---------|------------|------|
| `backend` | Node.js 20 + Express + AMC + LaTeX | 4000 |
| `frontend` | Next.js 16 + Ant Design v6 + TypeScript | 6767 |
| `db` | PostgreSQL 16 | 5432 |

---

## Prérequis

- [Docker](https://docs.docker.com/get-docker/) ≥ 24
- [Docker Compose](https://docs.docker.com/compose/) ≥ 2.20

---

## Démarrage rapide

```bash
# Se positionner dans le dossier
cd epsa-amc

# (optionnel) personnaliser les variables d'environnement
cp .env .env.local   # puis éditer .env.local

# Construire les images et démarrer les services
docker compose up --build
```

Puis ouvrir :
- **Frontend** → http://localhost:6767
- **API** → http://localhost:4000/api/health

### Données de démonstration

Le jeu de démonstration contient 6 examens cohérents (sujets, candidats,
questions et résultats) couvrant le cycle brouillon → imprimé → corrigé →
exporté :

```bash
# Développement
docker compose exec backend npm run seed:demo

# Production
docker compose -f docker-compose.prod.yml exec backend npm run seed:demo
```

Le script recrée uniquement les examens de démonstration (mêmes titres) et
conserve les autres données. Les examens de démonstration sont :
- Concours blanc – Mathématiques (corrigé, résultats)
- Évaluation – Biologie cellulaire (exporté, résultats)
- Test de positionnement – Français (imprimé, 4 questions)
- Examen AMC – Informatique (brouillon, 4 questions)
- Contrôle Continu — Productions Végétales & Écologie (imprimé, 18 candidats, 2 questions)
- Concours d’entrée EPSA 2026 — Épreuve de Mathématiques (100 candidats, 20 questions)

### Concours « grandeur nature » (100 candidats)

Pour produire un vrai projet AMC compilé, imprimé, scanné, corrigé et annoté :

```bash
# Après npm run seed:demo, dans le conteneur amc-worker (3 Go de RAM)
docker compose -f docker-compose.prod.yml exec amc-worker npm run build:demo-concours
```

Le script exécute le circuit complet avec les binaires `auto-multiple-choice`
réels : préparation LaTeX, génération des 100 copies nominatives, scans simulés
(400 pages à 300 dpi), analyse OMR, notation, association, copies annotées et
exports ODS/CSV. Il est rejouable et peut reprendre à l'étape scans :

```bash
docker compose -f docker-compose.prod.yml exec -e DEMO_CONCOURS_SKIP_BUILD=1 \
  amc-worker npm run build:demo-concours
```

Résultat attendu : 100 copies notées, moyenne autour de 11/20, 400 pages
scannées, 100 copies annotées et un PDF global `annotated/all_corrected.pdf`.

### Numérisation simulée

Le module **Numérisation** ne nécessite aucun scanner physique. Il génère des
pages à partir des copies de démonstration déjà présentes dans le projet de
concours, ou crée une page de démonstration si aucune copie n'est disponible.
Les options de résolution, de couleur, de recto-verso et de format (PDF ou
JPEG) sont appliquées lors de la génération.

Le mode **lot** simule un chargeur automatique en temps réel : de 10 à 100
copies, avec un débit proche d'un scanner de production, une progression page
par page, un débit calculé, un temps restant estimé et la possibilité
d'interrompre le lot. Chaque copie est générée dans un dossier daté
(`lot-...`) sous forme de PDF multipage ou d'images JPEG.

### Version minimaliste (sans Ollama)

Pour démarrer une version portable/minimaliste sans le service `ollama` :

```bash
docker compose -f docker-compose.minimal.yml up --build
```

Dans cette version, les onglets IA côté questions sont masqués via variables d'environnement :
- `VITE_SHOW_RAG_RESOURCES_TAB=false`
- `VITE_SHOW_GENERATE_QCM_TAB=false`

Vous pouvez les réactiver en les passant à `true` au lancement.

---

## Architecture

```
amc-v2/
├── auto-multiple-choice/    ← Code source AMC (monté en lecture seule dans le backend)
├── backend/
│   ├── Dockerfile           ← Node 20 + AMC + TeX Full
│   ├── package.json
│   └── src/
│       ├── index.js         ← Point d'entrée Express
│       ├── db.js            ← Pool PostgreSQL
│       ├── routes/
│       │   ├── exams.js     ← CRUD examens
│       │   ├── students.js  ← Import CSV candidats
│       │   ├── questions.js ← CRUD questions/réponses
│       │   ├── amc.js       ← Workflow AMC (init/prepare/print/analyse/note/export…)
│       │   ├── scans.js     ← Upload scans
│       │   └── results.js   ← Consultation résultats
│       └── services/
│           └── amcService.js ← Wrappers CLI AMC
├── frontend/
│   ├── Dockerfile
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── main.js
│       ├── App.vue
│       ├── api.js           ← Axios API client
│       ├── router.js
│       ├── views/           ← Pages
│       └── components/      ← Panneaux (Students, Questions, Workflow, Results)
├── db/
│   └── init/
│       └── 01_schema.sql    ← Schéma PostgreSQL
├── docker-compose.yml
└── .env
```

---

## Endpoints API

### Examens
| Méthode | URL | Description |
|---------|-----|-------------|
| POST | `/api/exams` | Créer un examen |
| GET | `/api/exams` | Lister les examens |
| GET | `/api/exams/:id` | Détail d'un examen |
| PUT | `/api/exams/:id` | Modifier un examen |
| DELETE | `/api/exams/:id` | Supprimer un examen |

### Étudiants
| Méthode | URL | Description |
|---------|-----|-------------|
| POST | `/api/students/upload/:examId` | Importer CSV (nom,prenom,matricule) |
| GET | `/api/students/:examId` | Lister les candidats |
| DELETE | `/api/students/:id` | Supprimer un étudiant |

### Questions
| Méthode | URL | Description |
|---------|-----|-------------|
| POST | `/api/questions/:examId` | Ajouter une question |
| POST | `/api/questions/import/:examId` | Importer des questions depuis JSON (`{ questions: [...] }`) |
| GET | `/api/questions/:examId` | Lister les questions |
| PUT | `/api/questions/:questionId` | Modifier une question |
| DELETE | `/api/questions/:questionId` | Supprimer une question |

### Workflow AMC
| Méthode | URL | Description |
|---------|-----|-------------|
| POST | `/api/amc/:examId/init` | Générer le fichier AMC-TXT |
| POST | `/api/amc/:examId/prepare` | Compiler LaTeX → PDF |
| POST | `/api/amc/:examId/print` | Générer les copies candidats |
| POST | `/api/amc/:examId/analyse` | OMR : analyser les scans |
| POST | `/api/amc/:examId/note` | Calculer les notes |
| POST | `/api/amc/:examId/associate` | Associer candidats ↔ copies |
| POST | `/api/amc/:examId/export?format=ods` | Exporter résultats (ods/csv) |
| POST | `/api/amc/:examId/annotate` | Générer les copies annotées |
| GET | `/api/amc/:examId/report` | Rapport de correction |
| GET | `/api/amc/:examId/download/:file` | Télécharger un fichier généré |
| GET | `/api/amc/jobs/:jobId` | Statut détaillé d'un job asynchrone |
| GET | `/api/amc/executions/:executionId` | Statut agrégé d'une exécution (jobs + batches) |
| POST | `/api/amc/executions/:executionId/batches/:stage/:batchKey/retry` | Rejouer un batch échoué (analyse) |

### Scans
| Méthode | URL | Description |
|---------|-----|-------------|
| POST | `/api/scans/upload/:examId` | Uploader des scans (PDF/JPG/PNG/TIFF) |
| GET | `/api/scans/:examId` | Lister les scans |
| DELETE | `/api/scans/:scanId` | Supprimer un scan |

### Résultats
| Méthode | URL | Description |
|---------|-----|-------------|
| GET | `/api/results/:examId` | Consulter les résultats |

---

## Hot-reload

Le code source est monté en volume dans chaque conteneur :
- **Backend** → `nodemon` surveille `backend/src/**` → rechargement automatique
- **Frontend** → `Vite HMR` surveille `frontend/src/**` → rechargement instantané dans le navigateur

Toute modification dans `backend/src/` ou `frontend/src/` est immédiatement prise en compte **sans redémarrer** Docker.

---

## Format CSV pour les candidats

```csv
nom,prenom,matricule
Alami,Mohammed,123456
Benali,Fatima,234567
```

Les colonnes acceptées (insensible à la casse) : `nom`/`last_name`, `prenom`/`first_name`, `matricule`/`code_massar`/`code`.

## UTILS CMD
```CMD
convert -density 300 exam.pdf \
  -quality 100 \
  -colorspace Gray \
  -alpha remove \
  -background white \
  page_%03d.png
```

## UTILS CMD PDF LOURDS
```CMD
mkdir -p tmp_magick

MAGICK_TEMPORARY_PATH=./tmp_magick convert -limit memory 1GiB -limit map 2GiB \
  -density 200 exam.pdf \
  -colorspace Gray \
  -alpha remove \
  -background white \
  page_%03d.png
```

---

## Workflow asynchrone AMC (BullMQ)

Le projet supporte désormais un mode asynchrone pour les étapes lourdes AMC :

- Queue Redis + BullMQ
- Worker(s) AMC séparés du backend API
- Suivi des jobs/batches en base (`jobs`, `job_logs`, `scan_batches`, `batch_results`)
- Découpage en lots pour les artefacts (`print`, `analyse`, `annotate`)
- Reprise ciblée d'un batch d'analyse

### Services Docker ajoutés

- `redis`
- `amc-worker` (scalable horizontalement)

### Variables utiles

- `AMC_ASYNC_BY_DEFAULT=true`
- `AMC_ASYNC_STEPS=prepare,print,analyse,note,associate,annotate,export`
- `AMC_BATCH_SIZE=100`
- `AMC_SCAN_BATCH_SIZE=100`
- `AMC_STORAGE_ROOT=/storage/exams`
- `AMC_STAGE_WORKER_CONCURRENCY=1`
- `AMC_BATCH_WORKER_CONCURRENCY=4`

### Lancer avec workers

```bash
docker compose up --build
```

Scalabilité locale:

```bash
docker compose up --build --scale amc-worker=4
```

Version RAG:

```bash
docker compose -f docker-compose.rag.yml up --build --scale amc-worker=4
```

### Arborescence de stockage asynchrone

```text
/storage/exams/{examId}/
  master/
  batches/
    batch_001/
    batch_002/
  scans/
  exports/
  logs/
```

### Tester un run asynchrone

```bash
# 1) Préparation
curl -X POST http://localhost:4000/api/amc/1/prepare \
  -H 'Content-Type: application/json' \
  -d '{"async":true}'

# 2) Impression (nominatif/anonyme)
curl -X POST http://localhost:4000/api/amc/1/print \
  -H 'Content-Type: application/json' \
  -d '{"async":true,"copy_mode":"named","batch_size":100}'

# 3) Analyse scans
curl -X POST http://localhost:4000/api/amc/1/analyse \
  -H 'Content-Type: application/json' \
  -d '{"async":true,"scan_batch_size":100,"scan_density":300}'
```

Réponse attendue:

```json
{
  "ok": true,
  "async": true,
  "queueJobId": "...",
  "executionId": "...",
  "statusUrl": "/api/amc/jobs/..."
}
```

Suivi:

```bash
curl http://localhost:4000/api/amc/jobs/<queueJobId>
curl http://localhost:4000/api/amc/executions/<executionId>
```

## UTILS CMD
```CMD
sudo apt install poppler-utils

pdftoppm -r 300 -png input.pdf output

Résuletats
output-001.png
output-002.png
...
```

docker compose up -d --build --scale amc-worker=4