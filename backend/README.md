# Chez Hamed Manager — Backend

Ce serveur ajoute deux choses à votre app :
1. **Synchronisation** de vos données (sauvegarde côté serveur)
2. **Notifications push réelles**, envoyées par le serveur lui-même — elles arrivent
   même si l'application est complètement fermée sur le téléphone (contrairement aux
   notifications locales de la PWA, qui exigent que l'app soit ouverte).

Important : je ne peux pas héberger ce serveur à votre place depuis cet environnement
(pas d'accès réseau ici). Voici comment le mettre en ligne vous-même, gratuitement,
en environ 5 minutes.

## 1. Générer vos clés de notification (VAPID)

```bash
npm install
npm run gen-vapid
```

Copiez les deux clés affichées.

## 2. Configurer les variables d'environnement

Copiez `.env.example` en `.env` et remplissez :
- `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` : générées à l'étape 1
- `API_KEY` : choisissez une longue chaîne secrète (ex: un mot de passe aléatoire) — elle protège votre API

## 3. Déployer gratuitement (Render.com — recommandé)

1. Créez un compte sur https://render.com
2. Créez un dépôt GitHub avec ce dossier `backend/` (ou glissez-le via leur interface si disponible)
3. Sur Render : **New → Web Service**, connectez votre dépôt
4. Build command : `npm install`
5. Start command : `npm start`
6. Dans l'onglet "Environment", ajoutez vos variables (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_CONTACT_EMAIL`, `API_KEY`)
7. Déployez : Render vous donne une URL du type `https://chez-hamed-backend.onrender.com`

D'autres hébergeurs gratuits similaires fonctionnent aussi : Railway.app, Fly.io, Cyclic.sh.

## 4. Relier l'app mobile à ce backend

Dans le fichier `index.html` de l'app (celui du dossier `chez-hamed-manager/`), cherchez
tout en haut du `<script>` :

```js
const API_BASE_URL = ''; // laissez vide = mode 100% hors-ligne (aucun backend)
const API_KEY_FRONTEND = '';
```

Remplacez par votre URL Render et votre clé :

```js
const API_BASE_URL = 'https://chez-hamed-backend.onrender.com';
const API_KEY_FRONTEND = 'la-meme-cle-que-dans-le-.env-du-serveur';
```

Réenregistrez le fichier, redéposez le dossier sur Netlify (ou votre hébergeur habituel).
L'app continue de fonctionner **sans connexion** comme avant (localStorage), mais
synchronise désormais aussi vers votre backend dès qu'une connexion est disponible,
et peut recevoir de vraies notifications push même app fermée.

## Test rapide une fois déployé

```bash
curl https://votre-url.onrender.com/api/health
```

Doit répondre `{"ok":true,...}`.

## Limites à connaître

- Render (plan gratuit) met le serveur en veille après inactivité ; le premier appel
  peut prendre quelques secondes le temps qu'il se réveille — les vérifications
  périodiques (`checkReminders`) ne tournent que pendant que le serveur est actif.
  Pour des rappels fiables 24h/24, un plan payant ou un hébergeur qui ne met pas en
  veille (Railway par ex.) est préférable.
- La base de données est un simple fichier JSON (`db.json`) : suffisant pour une
  boutique, mais migrez vers une vraie base (PostgreSQL, etc.) si le volume grandit.
