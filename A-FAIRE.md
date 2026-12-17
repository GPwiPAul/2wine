# 2Wine : liste d'actions (0 €, environ 2 heures)

Aucune carte bancaire à aucune étape. Coche au fur et à mesure.

## A. Comptes et clés (30 min)

- [ ] 1. Crée un compte sur https://github.com/signup
- [ ] 2. Crée un compte sur https://supabase.com (bouton « Start your project », connexion avec GitHub).
- [ ] 3. Dans Supabase : **New project**, nom `2wine`, région **West EU (Paris)**, plan **Free**. Note le mot de passe. Attends 2 minutes.
- [ ] 4. Va sur https://aistudio.google.com, **Get API key** puis **Create API key**. N'ajoute AUCUN moyen de paiement. Copie la clé.
- [ ] 5. Va sur https://www.carto.com/basemaps/apikey/, entre ton e-mail, récupère la clé CARTO reçue par e-mail.

## B. Base de données Supabase (10 min)

- [ ] 6. Supabase, menu **SQL Editor** : colle tout le fichier `supabase/schema.sql`, clique sur **Run**. (Il crée les tables, les règles de confidentialité et l'espace photos.)
- [ ] 7. Menu **Authentication**, puis **Emails** (modèles d'e-mails). Dans le modèle **Magic Link** ET dans **Confirm signup**, ajoute cette ligne dans le texte, puis enregistre :
  `<p>Votre code 2Wine : <strong>{{ .Token }}</strong></p>`
  (Sur iPhone, l'appli installée sur l'écran d'accueil ne partage pas la connexion de Safari : le code tapé dans l'appli évite ce problème.)

## C. Fonctions serveur (15 min)

- [ ] 8. Supabase, menu **Edge Functions**, puis **Secrets** : ajoute `GEMINI_API_KEY` = ta clé Gemini (étape 4).
- [ ] 9. **Edge Functions**, puis **Deploy a new function**, puis **Via Editor** : nom `analyse`, remplace le code par le fichier `supabase/functions/analyse/index.ts`, puis **Deploy**.
- [ ] 10. Même chose avec le nom `photo` et le fichier `supabase/functions/photo/index.ts`.

## D. Le site (20 min)

- [ ] 11. Supabase, **Project Settings**, puis **API** (ou **Data API** et **API Keys**) : copie la **Project URL** et la clé **anon** (ou **publishable**).
- [ ] 12. Ouvre `site/config.js` avec un éditeur de texte et remplace les 3 valeurs : URL Supabase, clé anon, clé CARTO. Enregistre.
- [ ] 13. Sur GitHub : **+** puis **New repository**, nom `2wine`, **Public**, coche **Add a README file**, **Create repository**.
- [ ] 14. Dans le dépôt : **Add file**, puis **Upload files**. Glisse TOUS les fichiers du dossier `site` (index.html, backend.js, config.js, geo.json, manifest.json, icon-512.png). **Commit changes**.
- [ ] 15. **Settings**, puis **Pages** : Branch = `main`, dossier `/ (root)`, **Save**. Attends 1 à 2 minutes : l'adresse s'affiche, du type `https://ton-pseudo.github.io/2wine/`.
- [ ] 16. Supabase, **Authentication**, puis **URL Configuration** : colle cette adresse dans **Site URL** et dans **Redirect URLs**. Enregistre.

## E. Premier essai (10 min)

- [ ] 17. Ouvre l'adresse sur ton iPhone dans **Safari**, puis **Partager**, puis **Sur l'écran d'accueil**.
- [ ] 18. Ouvre l'appli 2Wine depuis l'écran d'accueil, entre ton e-mail, tape le code reçu.
- [ ] 19. Ajoute une bouteille (par exemple Château Talbot 2016) : l'analyse arrive en 10 à 30 secondes, la photo juste après.
- [ ] 20. Envoie l'adresse à ta famille. Pour réserver l'appli à vos invités : **Authentication**, puis **Sign In / Providers**, décoche **Allow new users to sign up**, puis invite chaque personne depuis **Authentication**, puis **Users**, puis **Invite user**.

## Bon à savoir

- Si personne n'utilise l'appli pendant une semaine, Supabase met le projet en pause et t'envoie un e-mail avant. Il suffit d'ouvrir l'appli ou le tableau de bord Supabase pour le réveiller.
- Gemini gratuit : 500 recherches Google par jour pour toute la famille. Si la limite est atteinte, l'appli affiche « réessayez plus tard » et tout repart le lendemain. Les quotas du jour sont visibles sur https://aistudio.google.com/rate-limit
- L'envoi d'e-mails intégré à Supabase est limité à quelques e-mails par heure : connectez-vous chacun à votre tour la première fois. Une fois connecté, on le reste.
- Bouton « Exporter ma cave » dans l'onglet Valeur : garde une copie de temps en temps (le plan gratuit ne fait pas de sauvegarde).
- Pour une mise à jour de l'appli : remplace `index.html` dans le dépôt GitHub (Add file, Upload files). Ne réenvoie pas `config.js` si tu l'as déjà rempli.
- En cas de souci, ouvre Supabase, **Edge Functions**, la fonction concernée, onglet **Logs** : le message d'erreur y apparaît.
