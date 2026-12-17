# Benzed X Marketing — Invoices & Quotations

Offline-first Angular app that produces invoices and quotations in the Benzed X design:
wordmark header, big "Invoice" title, number/dates card, Billed To / From cards, service table with icons
(Qty × Unit Price), notes, totals with discount and tax and an orange "Total Amount" band, payment methods
(InstaPay, bank transfer, wallet, cash — set in Settings) and a contact footer. No signature or stamp. Arabic RTL interface, English PDF layout
with correct Arabic shaping for Arabic data, IndexedDB storage, PWA offline support, JSON backup/restore.
No backend, no API, no login.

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

## Data lives on the device

Everything is stored in the browser's IndexedDB on that device only. Use **إعدادات الشركة → النسخ الاحتياطي**
regularly and to move data to another device.

## Document model

- Numbering: invoices `BZX-YYYY-NNN`, quotations `BZX-Q-YYYY-NNN`; independent counters, never reused,
  numbers can be edited (the sequence continues from the highest number used).
- Line item: service picked from a ready-made list (Settings → قائمة الخدمات) or typed, short description,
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
  features/        dashboard, invoices, quotations, document-history, company-settings
  shared/          document-editor, items-table, overlays, icon, decimal-input, auto-grow, pipes,
                   arabic-text.ts (Arabic shaping + bidi + wrapping for PDF)
```

PDF text: jsPDF's own Arabic hooks are disabled; text is wrapped in logical order, shaped with `arabic-reshaper`
and reordered with `bidi-js`. Embedded font: IBM Plex Sans Arabic (SIL OFL).
