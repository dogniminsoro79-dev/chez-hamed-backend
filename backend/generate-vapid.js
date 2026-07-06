// Génère une paire de clés VAPID (publique/privée), nécessaires pour envoyer
// de vraies notifications push web. À exécuter UNE SEULE FOIS, puis copier
// le résultat dans votre fichier .env (voir .env.example).
const webpush = require('web-push');
const keys = webpush.generateVAPIDKeys();
console.log('\nAjoutez ces lignes à votre fichier .env :\n');
console.log('VAPID_PUBLIC_KEY=' + keys.publicKey);
console.log('VAPID_PRIVATE_KEY=' + keys.privateKey);
console.log('');
