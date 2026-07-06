/**
 * Chez Hamed Manager — Backend
 * ------------------------------------------------------------
 * Ce petit serveur fait deux choses :
 *  1) Sauvegarde une copie de vos données (produits, devis, commandes,
 *     agenda, clients) côté serveur, pour pouvoir les retrouver depuis
 *     plusieurs appareils.
 *  2) Envoie de VRAIES notifications push (via le protocole Web Push),
 *     qui arrivent même si l'application est totalement fermée sur le
 *     téléphone — contrairement aux notifications locales qui exigent
 *     que l'app soit ouverte (au moins en arrière-plan récent).
 *
 * Base de données : simple fichier JSON local (db.json), pas besoin
 * d'installer une vraie base de données pour démarrer.
 */
require('dotenv').config();
const express = require('express');
const cors = require('cors');
const webpush = require('web-push');
const FileSync = require('lowdb/adapters/FileSync');
const low = require('lowdb');
const path = require('path');

const adapter = new FileSync(path.join(__dirname, 'db.json'));
const db = low(adapter);
db.defaults({
  state: { products: [], quotes: [], orders: [], movements: [], appointments: [], clients: [] },
  subscriptions: [],
  notifiedLog: {}
}).write();

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

const API_KEY = process.env.API_KEY || '';
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const VAPID_CONTACT_EMAIL = process.env.VAPID_CONTACT_EMAIL || 'mailto:contact@example.com';

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(VAPID_CONTACT_EMAIL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
} else {
  console.warn('⚠️  Clés VAPID manquantes : les notifications push réelles seront désactivées tant que VAPID_PUBLIC_KEY et VAPID_PRIVATE_KEY ne sont pas définies (voir generate-vapid.js).');
}

// Protection simple par clé d'API (facultative si API_KEY est vide, mais fortement conseillée)
function requireApiKey(req, res, next) {
  if (!API_KEY) return next(); // pas de clé configurée -> ouvert (déconseillé en production)
  const provided = req.header('x-api-key');
  if (provided !== API_KEY) return res.status(401).json({ error: 'Clé API invalide ou manquante (en-tête x-api-key requis)' });
  next();
}

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.get('/api/vapid-public-key', (req, res) => res.json({ publicKey: VAPID_PUBLIC_KEY }));

// --- Synchronisation des données (stratégie simple : dernière écriture gagne) ---
app.get('/api/state', requireApiKey, (req, res) => {
  res.json(db.get('state').value());
});

app.post('/api/state', requireApiKey, (req, res) => {
  const incoming = req.body || {};
  const state = {
    products: incoming.products || [],
    quotes: incoming.quotes || [],
    orders: incoming.orders || [],
    movements: incoming.movements || [],
    appointments: incoming.appointments || [],
    clients: incoming.clients || []
  };
  db.set('state', state).write();
  res.json({ ok: true });
});

// --- Abonnement aux notifications push ---
app.post('/api/push/subscribe', requireApiKey, (req, res) => {
  const sub = req.body;
  if (!sub || !sub.endpoint) return res.status(400).json({ error: 'Abonnement invalide' });
  const subs = db.get('subscriptions').value();
  if (!subs.find((s) => s.endpoint === sub.endpoint)) {
    db.get('subscriptions').push(sub).write();
  }
  res.json({ ok: true });
});

app.post('/api/push/unsubscribe', requireApiKey, (req, res) => {
  const { endpoint } = req.body || {};
  db.set('subscriptions', db.get('subscriptions').value().filter((s) => s.endpoint !== endpoint)).write();
  res.json({ ok: true });
});

app.post('/api/push/test', requireApiKey, async (req, res) => {
  const sent = await sendPushToAll('Chez Hamed Manager', 'Ceci est une notification de test envoyée par le serveur 🎉');
  res.json({ ok: true, sent });
});

async function sendPushToAll(title, body) {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return 0;
  const subs = db.get('subscriptions').value();
  const payload = JSON.stringify({ title, body });
  let sent = 0;
  for (const sub of subs) {
    try {
      await webpush.sendNotification(sub, payload);
      sent++;
    } catch (err) {
      // Abonnement expiré ou invalide -> on le retire silencieusement
      if (err.statusCode === 404 || err.statusCode === 410) {
        db.set('subscriptions', db.get('subscriptions').value().filter((s) => s.endpoint !== sub.endpoint)).write();
      }
    }
  }
  return sent;
}

// --- Vérification périodique côté serveur (fonctionne même app fermée) ---
function fmt(n) {
  return new Intl.NumberFormat('fr-FR').format(Math.round(n)) + ' FCFA';
}

async function checkReminders() {
  const state = db.get('state').value();
  const log = db.get('notifiedLog').value() || {};
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  for (const p of state.products || []) {
    if (p.stock <= p.threshold) {
      const key = 'stock:' + p.id + ':' + today;
      if (!log[key]) {
        await sendPushToAll('Stock à surveiller', (p.stock === 0 ? 'Rupture: ' : 'Stock faible: ') + p.name + ' (reste ' + p.stock + ')');
        log[key] = true;
      }
    }
  }

  for (const a of state.appointments || []) {
    if (a.done || a.notifiedServer) continue;
    const dt = new Date(a.date + 'T' + a.time);
    const diffMin = (dt - now) / 60000;
    if (diffMin <= 30 && diffMin >= -60) {
      await sendPushToAll('Rappel rendez-vous', a.title + (a.client ? ' avec ' + a.client : '') + ' à ' + a.time);
      a.notifiedServer = true;
    }
  }

  for (const c of state.clients || []) {
    if (c.paid || c.type !== 'Crédit' || !c.due) continue;
    if (c.due < today) {
      const key = 'credit:' + c.id + ':' + today;
      if (!log[key]) {
        await sendPushToAll('Crédit impayé', c.name + ' doit ' + fmt(c.amount) + ' depuis le ' + c.due);
        log[key] = true;
      }
    }
  }

  for (const o of state.orders || []) {
    if (o.status === 'Livrée' || !o.deliveryDate) continue;
    if (o.deliveryDate <= today) {
      const key = 'delivery:' + o.id + ':' + today;
      if (!log[key]) {
        await sendPushToAll('Livraison à effectuer', 'Commande ' + o.id + ' (' + o.client + ') prévue le ' + o.deliveryDate);
        log[key] = true;
      }
    }
  }

  db.set('state', state).write();
  db.set('notifiedLog', log).write();
}

setInterval(() => { checkReminders().catch((e) => console.error('checkReminders error:', e)); }, 60 * 1000);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log('✅ Chez Hamed Manager backend démarré sur le port ' + PORT);
  if (!VAPID_PUBLIC_KEY) console.log('   → Lancez "npm run gen-vapid" puis renseignez le fichier .env pour activer les notifications push.');
});
