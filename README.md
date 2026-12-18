# Benzed X Marketing — Invoices & Quotations

Offline-first Angular app that produces invoices and quotations in the Benzed X design:
wordmark header, big "Invoice" title, number/dates card, Billed To / From cards, service table with icons
(Qty × Unit Price), notes, totals with discount and tax and an orange "Total Amount" band, payment methods
(InstaPay, bank transfer, Vodafone Cash, cash at office — set in Settings) and a contact footer. No signature or stamp.

- Interface in Arabic (RTL) or English (LTR) — switch from the sidebar or the login page.
- Each invoice/quotation is printed in English or Arabic (mirrored right-to-left layout), chosen in the editor.
- Download as PDF or PNG (PNG is rendered from the PDF with pdf.js, works offline).
- Font: Cairo (SIL OFL), with correct Arabic shaping in the PDF.
- IndexedDB storage, PWA offline support, JSON backup/restore. No backend.

## Run locally

```bash
npm ci
npm start            # http://localhost:4200 (service worker disabled in dev)
npm run build        # production build → dist/benzedx-invoices/browser
```

## Deploy to Vercel

`vercel.json` already contains the build command, output directory, SPA rewrite and service-worker cache headers.

1. Push this folder to a GitHub repository.
2. In Vercel: *Add New → Project → Import* the repository and click **Deploy** (settings come from `vercel.json`).

After the first online visit the app (fonts, logos, PDF engine) is cached and works fully offline.

## Login

Only one account can sign in (the email in `src/app/core/auth/auth.config.ts`). The password is not stored
in the code — only a salted PBKDF2-SHA256 hash, checked in the browser with Web Crypto (works offline).
5 wrong attempts lock the form for 30 seconds. "Remember me" keeps the session for 30 days on that device.

To change the password:

```bash
node scripts/hash-password.mjs "new password"
```

Paste the printed `salt`, `iterations` and `hash` into `auth.config.ts`, then build and deploy again.

Note: this is a front-end gate (there is no server). It keeps other people out of the app on a device,
but the data itself is stored in that browser, so do not share a device you do not trust.

## Languages

Arabic text in the code is the translation key; English texts are in `src/app/core/i18n/en.ts`
(`EN` for fixed texts, `EN_PATTERNS` for messages with numbers or names). Use `{{ 'نص' | t }}` in templates
or `i18n.t('نص')` in code. Invoice labels for both languages are in `PDF_TEXT` in `pdf-generator.service.ts`.

## Data lives on the device

Everything is stored in the browser's IndexedDB on that device only. Use **إعدادات الشركة → النسخ الاحتياطي**
regularly and to move data to another device.

## Document model

- Numbering: invoices `BZX-YYYY-NNN`, quotations `BZX-Q-YYYY-NNN`; independent counters, never reused,
  numbers can be edited (the sequence continues from the highest number used).
- Language: `lang` = `en` or `ar` per document (new documents use the language picked last time).
- Line item: service picked from a ready-made list (Settings → قائمة الخدمات, English and Arabic names) or typed, short description,
  icon, quantity × unit price.
- Optional discount and tax (default 14%, applied after the discount); due date (default issue date + 7 days).
- Optional separately-billed section (title, USD or EGP, items, note) printed in its own table and not added to the total.
- Every document stores a snapshot of the company data and logos, so old PDFs never change when settings change.

## Architecture

```
src/app/
  core/
    models/        document.models.ts, document-types.ts (prefixes, labels, PDF titles)
    services/      indexed-db, company-settings, document, document-numbering,
                   pdf-generator (InvoiceLayout = Benzed X design), backup, document-actions, ui
    auth/          auth.config.ts (email + password hash), auth.service.ts, auth.guard.ts
    i18n/          i18n.service.ts, t.pipe.ts, en.ts, title.strategy.ts
  features/        login, dashboard, invoices, quotations, document-history, company-settings
  shared/          document-editor, items-table, overlays, icon, decimal-input, auto-grow, pipes,
                   arabic-text.ts (Arabic shaping + bidi + wrapping for PDF)
```

PDF text: jsPDF's own Arabic hooks are disabled; text is wrapped in logical order, shaped with `arabic-reshaper`
and reordered with `bidi-js`. Embedded font: Cairo (SIL OFL). The bundled Cairo files have extra cmap entries
that map Arabic isolated presentation forms to the base letters (Cairo lacks them), so jsPDF measures and
draws them correctly.
