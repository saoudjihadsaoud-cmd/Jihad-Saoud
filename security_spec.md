# Spécification de Sécurité — Solutions d'Ameublement ERP

## 1. Invariants de Données (RBAC Zero-Trust)
1. Seul le **Directeur** (email vérifié `jihadediting@gmail.com` ou compte avec `role == 'directeur' && active == true`) accède à l'ensemble des modules (`caisse`, `commercial`, `comptabilite`, `administration`).
2. Un nouvel utilisateur non-directeur qui se connecte avec Google ne peut créer que son propre profil `/users/{uid}` avec `role == 'en_attente'` et `active == false`. Il ne peut jamais s'auto-attribuer `directeur` ni modifier son propre rôle ou statut `active`.
3. Le rôle **caisse** accède uniquement aux ventes POS, aux sessions Z, à la lecture des produits/clients et à la décrémentation du stock lors d'une vente (`affectedKeys().hasOnly(['stock', 'updatedAt'])`).
4. Le rôle **commercial** gère les clients, les produits et les documents commerciaux (devis, BL, factures, avoirs). Il ne peut accéder ni à la comptabilité, ni à la banque, ni à la paie, ni aux paramètres d'administration.
5. Le rôle **comptable** gère les écritures comptables, comptes bancaires, mouvements et la paie, et peut lire les documents commerciaux et ventes POS pour la TVA et le rapprochement.
6. Les documents `audit_logs` sont en ajout seul (immuables, aucune modification ni suppression) et lisibles uniquement par le Directeur.
7. Tout champ `createdAt`/`updatedAt` est validé avec `request.time`.

## 2. Payloads de Test ("Dirty Dozen")
1. Création `/users/attacker` avec `role: 'directeur'` par un compte non-directeur → `PERMISSION_DENIED`.
2. Modification de `/users/{uid}` pour passer `role` de `'caisse'` à `'directeur'` → `PERMISSION_DENIED`.
3. Ajout d'un champ fantôme `isAdmin: true` sur `/clients/{id}` → `PERMISSION_DENIED`.
4. Injection d'un ID de document invalide (`../evil` ou >128 caractères) → `PERMISSION_DENIED`.
5. Accès à `/payroll_employees` par un utilisateur `caisse` ou `commercial` → `PERMISSION_DENIED`.
6. Accès à `/accounting_entries` par un utilisateur `en_attente` → `PERMISSION_DENIED`.
7. Suppression ou modification d'un `/audit_logs/{id}` même par un collaborateur → `PERMISSION_DENIED`.
8. Modification d'un champ `salePriceHT` sur `/products/{id}` par un utilisateur `caisse` → `PERMISSION_DENIED`.
9. Écriture sur `/company_settings/main` par un `commercial` ou `comptable` → `PERMISSION_DENIED`.
10. Faux timestamp client `createdAt` différent de `request.time` → `PERMISSION_DENIED`.
11. Tableau `items` de plus de 50 lignes dans `/commercial_docs/{id}` → `PERMISSION_DENIED`.
12. Accès avec `email_verified == false` usurpant l'email du directeur → `PERMISSION_DENIED`.
