# Tujenge Hub on Cloudflare

This is the existing `tujenge` app, with its original screens and ledger operations retained. Firebase is no longer used at runtime. `tujenge-new` was not used.

## Sign-in

- Members create an account using a Tanzanian mobile number and a private six-digit PIN, then complete the existing membership form.
- Admin signs in with the owner email and a separately provisioned password.
- Account settings supports credential changes. Admin can reset a member PIN after confirming their identity.
- Sessions use random server-managed tokens in Secure, HttpOnly, SameSite cookies. Logout and credential changes revoke sessions.
- PIN/password hashes use salted PBKDF2. Sign-in attempts are limited by account and source address.

Phone-number ownership is not verified by SMS in this flow. Membership and account recovery should be handled by the group administrator.

## Data

The Worker stores the group ledger in a dedicated SQLite-backed Durable Object. On first use it creates the schema and initializes Tujenge Hub with zero members and balances. Demo records are used by the isolated tests.

Existing ledger calculations run on the Worker. The server derives permissions and actor identity from the session, checks ownership, and loads authoritative records before applying changes. Conditional revision updates prevent simultaneous operations from silently overwriting each other.

## Build and deploy

```sh
npm install
npm run build
npm test
npm run deploy
```

Cloudflare credentials are provided through Wrangler's own authentication. To provision the first administrator, set the `TUJENGE_ADMIN_PASSWORD` Worker secret to a private password of 12–128 characters, then sign in with the owner email. The first request initializes the administrator using a salted password hash. Remove the bootstrap secret after confirming sign-in. Changing the secret does not replace an existing administrator password.

The app's original static images remain at their original URLs. API paths run through the Worker before static assets. The member and administrator screens, documents, meetings, loan operations, payment adjustments, fines, and Jamii payout operations retain their existing interfaces.

Reminder scheduling and external messaging require separate operational configuration; this authentication change does not connect an SMS or WhatsApp sending provider.

## Validation

`test-auth.mjs` runs against an isolated SQLite database. It covers registration, login, saved ledger changes, ownership and admin restrictions, private data, duplicate payment rejection, session revocation, rate limits, origin checks, account recovery, admin document/meeting/fine operations, and concurrent writes.

Live verification covered admin login/logout and session persistence, member registration/login/logout, access restrictions, public page/assets, and the absence of Firebase from the deployed client bundle. The temporary live test account was removed.

Prior live version for rollback: `c92d6029-77cc-4fde-ab62-e3c60c896bd0`.
