# Common Ground Cafe POS

A local-first, offline-capable point-of-sale app for a small cafe. The application runs entirely in the browser: there is no API server, account service, or cloud database requirement. IndexedDB (through Dexie.js) is the source of truth, and a generated service worker caches the static app shell for offline use after the first production load.

## Quick start

**Requirements:** Node.js 20 or newer and npm. Use a secure browser context for Web Crypto and IndexedDB; `localhost` and HTTPS are supported.

```bash
npm install
npm run dev
```

Open the Vite URL printed in the terminal. For a production build and local preview:

```bash
npm run build
npm run preview
```

Deploy the contents of `dist/` to any static host that supports HTTPS and SPA history fallback to `index.html`. No backend environment variables are needed. The installable web app manifest and service worker are generated during the production build.

## Demo accounts

The first launch seeds the cafe, categories, sample menu and two local accounts:

| Role | Username | Password |
| --- | --- | --- |
| Admin | `admin` | `admin123` |
| Cashier | `cashier` | `cashier123` |

The demo credentials are intentionally simple. Add named team accounts and deactivate the demo accounts in **Settings → Team access** before using the app for live transactions. New passwords require at least 10 characters. User passwords are stored as per-user PBKDF2-SHA-256 hashes with random salts; the plaintext password is not saved.

## Cashier workflow

1. Sign in as a cashier or administrator.
2. On **Billing**, choose a category, search or tap an available item. `Ctrl/⌘ + K` focuses menu search.
3. Change quantities, remove lines, apply a bill-level discount and choose Cash, UPI, Card or Other.
4. Select **Save bill**. Bill numbers are unique, date-sequenced `CG-YYYYMMDD-####` values.
5. Print the saved receipt in narrow thermal or A4 layout, or start the next bill. Recent bills are searchable in **Bill history**.

Prices, names, categories and tax rates are copied into bill line snapshots at checkout, so later menu edits do not rewrite history. Discount is allocated across lines proportionally before tax is calculated at each line's tax rate. Prices are treated as tax-exclusive.

Completed bills are append-only in the app. Administrators can record partial refunds or full cancellations as separate, timestamped adjustment records with a reason; the original bill is never edited. Reports subtract adjustments on the date they are recorded.

## Screens and permissions

- **Cashier:** Billing and Bill history (including receipt reprints).
- **Admin:** Billing, Menu items, Categories, Bill history, Sales reports, Settings, and Backup & restore.
- Admin-only screens are protected by route checks as well as omitted from the cashier navigation.
- Unavailable menu items are deactivated rather than deleted. Categories with linked items cannot be removed until the items are moved.
- Destructive actions such as deactivation and restore require confirmation.

## Local data and offline behavior

- Dexie stores users, categories, menu items, bills, adjustments, settings and bill-number counters in the browser's IndexedDB.
- Changes update the UI through Dexie live queries and survive reloads in the same browser profile.
- The production service worker precaches the built HTML, JavaScript, CSS, icons and lazy-loaded screens. After one successful load while online, the app shell can reopen offline. Google Drive operations are the only feature that intentionally needs internet access.
- Data is local to one browser profile/device. Clearing site data, changing browsers or using private browsing can remove it. Export JSON backups regularly.
- Local browser credentials and role checks protect normal app flows; they are **not** a replacement for server-side authentication or device-level encryption. Do not use a shared, untrusted device for sensitive business data.

## Import and backup

### Full JSON backup

**Backup & restore → Download JSON backup** exports the complete database snapshot, including user password hashes, adjustment history and settings. It does not contain plaintext passwords. Keep the file private. Restoring replaces all cafe data in the current browser, requires confirmation, and signs the current user out so an account from the restored backup must sign in.

### Menu CSV

The menu CSV format is:

```csv
name,category,price,taxRate,available
Honey oat latte,Coffee,230,5,true
```

Use **Download CSV sample template** for an example. CSV import adds valid, new items only; it never overwrites existing items. Category names must already exist. Duplicate names and invalid rows are skipped and reported. Menu export and bill/report export are also available as CSV.

### Optional Google Drive backup

Google Drive is an optional copy/restore path, not the application database. To enable it:

1. Create a Google OAuth **Web application** client ID and enable the Google Drive API in its Google Cloud project.
2. Add the exact site origin (for local use, for example `http://localhost:5173`) to the OAuth client's authorized JavaScript origins. Add the deployed HTTPS origin before using it in production.
3. Enter the client ID in **Backup & restore → Google Drive backup**, then use **Back up to Drive** or **Find Drive backup**.

The app requests the `drive.appdata` scope and stores a single JSON snapshot in the signed-in account's hidden app data folder. Google sign-in is loaded only when a Drive action is used. Drive restore first previews the backup; local replacement still needs an explicit confirmation. OAuth consent/origin configuration is managed in Google Cloud; no client secret or backend is included in this frontend app.

## Cafe configuration

- Update cafe name, address, phone, tax registration number, receipt footer, currency and the default tax rate in **Settings**.
- Currency defaults to INR and should be set before checkout begins; it is locked after the first completed bill to protect historical totals. The default tax applies to newly created menu items; existing items retain their own tax rate until edited.
- Manage team accounts in **Settings → Team access**. Prefer cashier roles for counter staff; only administrators can access management, reports, settings and backups.
- Seeded sample menu: Coffee, Tea, Snacks, Meals and Desserts, with representative cafe prices in INR.

## Main technologies

React 18 · TypeScript · Vite · Tailwind CSS · React Router · Dexie.js / IndexedDB · Recharts · Lucide icons · Workbox PWA service worker.

## Project layout

```text
src/
  components/     App shell, reusable UI controls and toast notifications
  context/        Local session and role context
  lib/            Dexie schema/seed, credentials, billing, receipt, CSV, backup and Drive helpers
  pages/          Login, POS, menu, categories, bills, reports, settings and backup screens
  types.ts        Shared domain entities
  styles.css      Responsive theme and component styling
public/           App favicon
```
