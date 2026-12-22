# FitTrack

FitTrack est une application de suivi sportif construite avec React, TypeScript, Vite, Tailwind CSS, Netlify Functions et PostgreSQL/Neon.

## Installation

```bash
npm ci
cp .env.example .env
```

Renseigne dans `.env` :

- `NETLIFY_DB_URL` : chaîne de connexion PostgreSQL/Neon, utilisée uniquement côté serveur ;
- `JWT_SECRET` : secret aléatoire d’au moins 32 caractères, par exemple avec `openssl rand -hex 32` ;
- `URL` : URL publique canonique du site en HTTPS ;
- `BREVO_API_KEY`, `EMAIL_FROM` et `EMAIL_FROM_NAME` : configuration de l’envoi des e-mails ;
- `DEPLOY_URL` : URL de déploiement de repli configurée par la plateforme, si nécessaire.

Ne diffuse jamais de valeurs réelles dans `.env.example`.

## Base de données

Le backend utilise une chaîne de connexion PostgreSQL/Neon (`NETLIFY_DB_URL`).

- **Netlify Database natif :** les fichiers de `netlify/database/migrations/` sont appliqués automatiquement au déploiement du site.
- **Base Neon externe :** exécute les migrations dans l’ordre alphanumérique depuis le SQL Editor de Neon.
- **Installation manuelle :** `netlify-database-setup.sql` reprend le schéma complet et les migrations additives.

Les migrations déjà appliquées ne sont pas modifiées. Les nouveaux durcissements sont livrés dans des migrations additives distinctes.

## Commandes

```bash
npm run dev      # serveur de développement
npm run build    # vérification TypeScript et build de production
npm run lint     # analyse ESLint
npm run preview  # prévisualisation du build
npm audit        # analyse des dépendances
```

`install.sh` utilise `npm ci` avec le fichier de verrouillage et ne télécharge pas d’installateur distant.

## Sécurité intégrée

- mots de passe hachés avec PBKDF2-SHA512, sel aléatoire et comparaison à temps constant ;
- sessions JWT HS256 dans des cookies `HttpOnly`, avec rotation atomique des jetons de renouvellement ;
- aucun JWT dans `localStorage`, suppression des anciennes clés de session ;
- protection CSRF par double soumission, origine vérifiée et CORS limité à l’origine configurée ;
- codes e-mail à usage unique, stockés sous forme de hash et transportés hors des URL ;
- limitation de débit applicative sur les routes sensibles et bornage des corps de requête ;
- création atomique des séances avec exercices, rotations de jetons et révocation groupée ;
- réauthentification par mot de passe avant suppression du compte ;
- contrôles de propriété, validation des entrées, contraintes PostgreSQL additives et exports paginés ;
- en-têtes CSP, HSTS, `Referrer-Policy`, `X-Content-Type-Options` et `Permissions-Policy` ;
- PWA avec mise à jour demandée par l’utilisateur, exclusion de l’API du cache et police auto-hébergée ;
- dépendances verrouillées et audit npm à zéro vulnérabilité au moment de la vérification.

La déconnexion locale est immédiate. Si le serveur est injoignable, une marque locale demande de rejouer la révocation au retour du réseau ; les cookies de session disparaissent à la fermeture du navigateur.

## Documentation de sécurité

Le texte prêt à intégrer dans la documentation technique est disponible dans [documentation-securite.md](documentation-securite.md).

## Exploitation de production

Teste les migrations sur une copie de la base avant le déploiement. Pour tout accès SQL direct à la base, configure un rôle PostgreSQL à privilèges minimaux et évalue RLS avec les administrateurs de la plateforme ; ces réglages de plateforme ne sont pas modifiés automatiquement par les migrations applicatives. Les protections de limitation de débit de la plateforme peuvent compléter la limitation applicative pour obtenir une limite globale entre instances.
