# EVALIA — Nouvelle Interface Frontend (EPSA Agadir)

Refonte complète du frontend de la plateforme d'évaluation automatisée et de gestion des examens QCM **EVALIA** basée sur le socle technique moderne de référence (`epsa-admission`).

---

## 1. Stack Technique & Bibliothèques

- **Framework :** [Next.js 16](https://nextjs.org/) (App Router, compilation Webpack optimisée, output standalone).
- **Bibliothèque UI :** [Ant Design v6](https://ant.design/) (`antd 6.7.2`) avec `@ant-design/icons` et `@ant-design/nextjs-registry`.
- **Formulaires & Schémas :** [Formily v2](https://formilyjs.org/) (`@potop/formily-antd-v6`, `@formily/core`, `@formily/react`) & [Zod](https://zod.dev/).
- **Gestion d'état serveur & Cache API :** [TanStack React Query v5](https://tanstack.com/query) (`@tanstack/react-query`).
- **Graphiques & Visualisation :** [Recharts 3](https://recharts.org/) (histogrammes de distribution des notes et statistiques des questions).
- **Notifications :** [Sonner](https://sonner.emilkowal.ski/) (`sonner 2.0.8`).
- **Styles & Thème :** [Tailwind CSS v4](https://tailwindcss.com/) (`@tailwindcss/postcss`) & design tokens institutionnels EPSA Agadir (vert agronomique `#15803d`, rayon de courbure 10px, thèmes clair et sombre SSR sans flash).
- **Internationalisation :** [next-intl v4](https://next-intl-docs.vercel.app/) avec support complet Français (LTR), Arabe marocain (RTL `ar-MA`) et Anglais.
- **Gestionnaire de paquets :** `pnpm` (>= 10.0.0).

---

## 2. Architecture & Organisation des Dossiers

```
epsa-amc/frontend/
├── messages/               # Catalogues de traduction (fr.json [source de vérité], ar.json, en.json)
├── public/                 # Assets statiques, logos EPSA, polices et icônes
├── src/
│   ├── app/                # Routes Next.js App Router
│   │   ├── (app)/          # Routes sécurisées de l'application (AppShell)
│   │   │   ├── exams/      # Liste des examens, création (/exams/new), détail (/exams/[id])
│   │   │   │   └── [id]/   # Sous-routes : /students, /questions, /workflow, /results
│   │   │   ├── scanner/    # Gestionnaire de Scanner HP réseau
│   │   │   ├── settings/   # Paramètres d'apparence et de profil
│   │   │   └── dashboard/  # Vue principale
│   │   ├── api/
│   │   │   └── backend/    # BFF Proxy same-origin vers le backend AMC (port 4000)
│   │   ├── layout.tsx      # Root layout (ThemeProvider, NextIntl, Toaster)
│   │   └── globals.css     # Styles globaux Tailwind v4 et Ant Design
│   ├── components/         # Composants partagés
│   │   ├── crud/           # DataTable, TableSettings, Modales CRUD
│   │   ├── layout/         # AppShell, Sidebar, Topbar, NavIcons, Breadcrumbs
│   │   ├── shared/         # PageHeader, StatCard, useConfirm, ThemeToggle
│   │   └── formily/        # Connecteurs Formily Ant Design v6
│   ├── features/           # Modules métier autonomes
│   │   ├── exams/          # Tableaux de bord examens, édition, création avec Live Preview
│   │   ├── students/       # Import CSV de candidats, clé d'association, export émargement
│   │   ├── questions/      # Banque de questions QCM, RAG pgvector et génération IA
│   │   ├── workflow/       # Stepper AMC à 3 étapes (Génération, Scans & Découpage, Correction)
│   │   ├── results/        # Histogramme Recharts, classement, diagnostic & reload de pages
│   │   ├── scanner/        # Pilotage du scanner HP, explorateur de scans, visionneuse d'images
│   │   ├── navigation/     # Configuration des menus et fil d'Ariane
│   │   ├── site/           # Identité et configuration de l'application
│   │   └── theme/          # Tokens graphiques et gestion du mode sombre
│   └── libs/               # Utilitaires API, formatage de dates, client HTTP
```

---

## 3. Communication avec le Backend EVALIA

Le frontend communique avec le backend Node.js existant (port 4000) via une route BFF (Backend-For-Frontend) dédiée :
- **Route proxy :** `/api/backend/[...path]`
- **Cible par défaut :** `http://localhost:4000/api` (ou variable d'environnement `BACKEND_INTERNAL_URL` / `NEXT_PUBLIC_API_URL`).
- **Support complet :**
  - Requêtes JSON standard (CRUD examens, questions, scanner, notation).
  - Téléversements volumineux `multipart/form-data` (fichiers CSV candidats, scans de copies, archives portables ZIP/TAR, supports RAG).
  - Flux binaires de téléchargement direct (PDFs d'émargement, corrigés annotés, classeurs ODS/CSV, archives portables).
  - Timeout allongé (300 secondes) pour absorber les traitements lourds AMC et vectorisation IA.

---

## 4. Démarrage et Commandes

### Prérequis
- Node.js >= 22.12.0
- pnpm >= 10.0.0

### Installation des dépendances
```bash
pnpm install
```

### Lancement en mode développement
```bash
# Sur le port par défaut (6767)
pnpm run dev

# Ou sur le port 5173
pnpm run dev:5173
```

### Vérification de types & Qualité de code
```bash
# Vérification TypeScript
pnpm run typecheck

# Linter et vérification du format
pnpm run lint

# Formatage automatique
pnpm run format
```

### Exécution des tests automatisés
```bash
pnpm run test
```

### Build de production
```bash
pnpm run build
pnpm start
```

---

## 5. Fonctionnalités Migrées & Équivalence Fonctionnelle

Toutes les fonctionnalités de l'ancien frontend Vue.js (`./epsa-amc/frontend-gr`) ont été reproduites et sublimées dans le nouveau frontend :

1. **Tableau de bord des examens :** double affichage Table / Cartes, KPIs statistiques (Total, En cours, Corrigés, Exportés), filtres et recherche instantanée, exportation & importation d'archives portables `.zip` et `.tar`.
2. **Création d'examen :** formulaire à double onglet (général et marges AMC), clavier virtuel arabe interactif pour saisie RTL, aperçu interactif en direct (*Live Sheet Preview*) simulant le sujet d'examen avec ses repères optiques.
3. **Candidats & Émargement :** importation CSV avec détection de colonnes, choix de la clé d'association et tri de tirage des copies, sélection multiple, export PDF d'émargement et export CSV.
4. **Questions & RAG IA :** gestion de documents de cours indexés dans `pgvector`, assistant IA de génération automatique de QCM (paramétrage difficulté, nombre de choix, focus), éditeur modal de QCM et import JSON.
5. **Workflow AMC en 3 étapes :**
   - *Étape 1 :* Choix copies nominatives vs anonymes, compilation LaTeX, calage et impression PDF.
   - *Étape 2 :* Dépôt direct ou par lot de scans, intégration scanner réseau, analyse optique des cases.
   - *Étape 3 :* Notation, association des copies, génération des copies annotées individuelles et exports ODS/CSV/PDF.
6. **Résultats & Analytics :** KPIs analytiques, histogramme Recharts de distribution des notes, classement officiel, tableau détaillé avec puces de diagnostic de copie (complète, suspecte, page manquante), boîte de dialogue plein écran de rechargement d'une page manquante avec prévisualisation.
7. **Gestionnaire de Scanner HP :** statut en ligne/hors ligne en direct, configuration réseau (IP, port, dossiers), lancement de numérisation (ADF/vitre, résolution, couleur, duplex), explorateur de fichiers (arborescence, breadcrumbs, modes liste/grille) et visionneuse d'images intégrée (zoom, rotation, téléchargement).
