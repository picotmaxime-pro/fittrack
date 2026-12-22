# Architecture FitTrack

FitTrack est une PWA de suivi sportif construite avec React, TypeScript et Vite. L’application statique est hébergée sur Netlify, les opérations sensibles passent par des Netlify Functions et les données sont stockées dans Netlify Database (PostgreSQL). Brevo envoie les e-mails de vérification et de réinitialisation.

## Schéma global

```mermaid
flowchart TB
  U["Utilisateur"]

  subgraph Client["Navigateur — React, TypeScript et Vite"]
    Pages["Pages et composants<br/>Auth · VerifyEmail · ResetPassword<br/>AuthLayout · CodeInput"]
    State["Contextes et adaptateur API<br/>AuthContext · WorkoutContext · supabase.ts"]
    Secure["Liens sécurisés<br/>secureLink.ts"]
  end

  subgraph Netlify["Netlify"]
    Functions["Fonctions API<br/>api.ts · server-utils.ts"]
    Database[("PostgreSQL<br/>Netlify Database")]
    Static["Application statique et PWA<br/>dist · public · service worker"]
    Migrations["Migrations SQL<br/>versionnées"]
  end

  Brevo["Brevo SMTP"]

  U --> Pages
  Pages --> State
  Pages --> Secure
  Secure -->|"Préremplissage ou validation automatique de la vérification e-mail"| State
  State -->|"Requêtes JSON, cookies HttpOnly et protection CSRF"| Functions
  Functions --> Database
  Functions -->|"E-mails de vérification et de réinitialisation"| Brevo
  Brevo -->|"Lien sécurisé ou code à usage unique"| U
  U -->|"Ouvre le lien reçu"| Pages
  Static --> Pages
  Migrations -->|"Application au déploiement"| Database
```

## Parcours d’authentification

1. **Inscription ou connexion** : le frontend appelle `/api/auth/signup` ou `/api/auth/signin`. L’API vérifie les informations, applique les contrôles de sécurité et crée la session dans PostgreSQL.
2. **Vérification e-mail** : Brevo envoie un lien ou un code. Le lien ouvre `/verify-email`, préremplit le jeton et déclenche automatiquement `/api/auth/verify-email`. Le jeton reste haché en base, à usage unique et expirant.
3. **Réinitialisation** : le lien ouvre `/reset-password` et préremplit le code. L’utilisateur doit ensuite choisir et confirmer un nouveau mot de passe avant l’appel à `/api/auth/confirm-reset-password`.
4. **Session** : les tokens de session sont transportés dans des cookies HttpOnly. Le frontend utilise un jeton CSRF pour les requêtes modifiant l’état et ne stocke pas le JWT dans `localStorage`.

## Arborescence principale

```text
FitTrack-portfolio/
├── src/
│   ├── components/
│   │   ├── AuthLayout.tsx       Habillage commun Auth, vérification et réinitialisation
│   │   ├── CodeInput.tsx        Champ de code avec Coller et Copier
│   │   ├── Layout.tsx           Structure des pages authentifiées
│   │   └── ProtectedRoute.tsx   Protection des routes privées
│   ├── contexts/
│   │   ├── AuthContext.tsx      État d’authentification
│   │   ├── ThemeContext.tsx     Thème clair et sombre
│   │   └── WorkoutContext.tsx   État des entraînements
│   ├── lib/
│   │   ├── supabase.ts          Adaptateur local des appels API
│   │   ├── secureLink.ts        Lecture et nettoyage des liens sécurisés
│   │   └── userStorage.ts       Stockage local non sensible
│   ├── pages/
│   │   ├── Auth.tsx             Connexion, inscription et demande de réinitialisation
│   │   ├── VerifyEmail.tsx      Vérification automatique ou manuelle de l’e-mail
│   │   ├── ResetPassword.tsx    Choix d’un nouveau mot de passe
│   │   └── ...                  Accueil, séances, programmes, historique et réglages
│   ├── App.tsx                  Routes React
│   ├── main.tsx                 Montage React et enregistrement de la PWA
│   └── index.css                Police, thème et styles partagés
├── netlify/
│   ├── functions/
│   │   ├── api.ts               Routes API et logique métier
│   │   └── server-utils.ts      Sessions, sécurité, base et modèles d’e-mails
│   └── database/migrations/     Migrations PostgreSQL versionnées
├── public/
│   ├── fonts/                   Plus Jakarta Sans
│   ├── logo/                    Logo FitTrack
│   ├── menu-media/              Image de la page Auth
│   ├── _headers                 En-têtes de sécurité et service worker
│   └── _redirects               Redirection SPA
├── dist/                        Build généré, ignoré par Git
├── node_modules/                Dépendances locales, ignorées par Git
├── netlify.toml                 Build, functions et redirections Netlify
├── vite.config.ts               Build Vite et configuration PWA
├── package.json                 Scripts et dépendances
├── package-lock.json            Versions verrouillées des dépendances
└── .env.example                 Modèle de configuration sans secrets
```

## Tables PostgreSQL

- `users`, `profiles`
- `email_verifications`, `password_resets`, `auth_refresh_tokens`
- `sessions`, `session_exercises`, `sets`
- `workout_instances`, `workout_instance_sets`

Les migrations sont versionnées dans `netlify/database/migrations` et appliquées par Netlify lors du déploiement.

## Séparation des responsabilités

| Couche | Responsabilité |
| --- | --- |
| React | Affichage, navigation, formulaires et état local |
| Netlify Functions | Authentification, autorisation, validation, transactions et envoi des e-mails |
| PostgreSQL | Persistance des utilisateurs, séances, entraînements et jetons hachés |
| Brevo | Transmission des e-mails transactionnels |
| Netlify CDN / PWA | Distribution de l’application statique, des assets et du service worker |

Les variables sensibles restent dans les variables d’environnement Netlify. Le fichier `.env` est ignoré par Git ; seul `.env.example` est versionné.
