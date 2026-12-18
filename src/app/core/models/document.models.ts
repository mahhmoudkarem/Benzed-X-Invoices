export type DocumentType = 'quotation' | 'invoice';

export type Currency = 'EGP';

export interface SignatureSettings {
  /** Print a signature section at the end of documents (off by default, like the original invoice design). */
  enabled: boolean;
  /** Print the signatory name / title under "Authorized Signature". */
  showSignatoryName: boolean;
  signatoryName: string;
  signatoryTitle: string;
  /** Reserve a box for the company stamp. */
  showCompanyStamp: boolean;
  /** Add a "Customer Acceptance" signature block (quotations only). */
  showCustomerSignature: boolean;
}

export interface CompanySettings {
  id: 'company';
  nameEn: string;
  nameAr: string;
  address: string;
  phone: string;
  email: string;
  taxNumber: string;
  commercialRegNumber: string;
  additionalInfo: string;
  /** Logo for light backgrounds (app sidebar), PNG data URL. */
  logo: string;
  /** Light version of the logo for the dark PDF header band, PNG data URL. */
  logoOnDark: string;
  /** Line printed in the PDF footer band, e.g. "Thank you for your business!". */
  footerNote: string;
  website: string;
  /** Header wordmark: "BENZED" + accent "X" + second line "Marketing". */
  wordmarkMain: string;
  wordmarkAccent: string;
  wordmarkSub: string;
  /** Header tagline, e.g. "Digital Marketing Agency". */
  tagline: string;
  taglineAr: string;
  /** Header services line, e.g. "Strategy • Content • Media Buying • Growth". */
  servicesLine: string;
  servicesLineAr: string;
  /** Notes pre-filled on new Arabic invoices. */
  defaultNotesAr: string;
  payment: PaymentSettings;
  /** Ready-made services offered in the item dropdown. */
  servicesCatalog: CatalogService[];
  defaultTaxEnabled: boolean;
  defaultTaxRate: number;
  /** Days between issue date and due date for new invoices. */
  defaultDueDays: number;
  currency: Currency;
  defaultNotes: string;
  defaultQuotationTerms: string;
  defaultQuotationValidity: string;
  signature: SignatureSettings;
  updatedAt: string;
}

/** Frozen copy of the company data stored inside every document. */
export interface CompanySnapshot {
  nameEn: string;
  nameAr: string;
  address: string;
  phone: string;
  email: string;
  taxNumber: string;
  commercialRegNumber: string;
  additionalInfo: string;
  logo: string;
  logoOnDark: string;
  footerNote: string;
  website: string;
  wordmarkMain: string;
  wordmarkAccent: string;
  wordmarkSub: string;
  tagline: string;
  taglineAr: string;
  servicesLine: string;
  servicesLineAr: string;
  payment: PaymentSettings;
  signature: SignatureSettings;
  capturedAt: string;
}

/** Payment methods printed at the bottom of invoices. */
export interface PaymentSettings {
  instapay: { enabled: boolean; phone: string; handle: string };
  wallet: { enabled: boolean; label: string; labelAr: string; number: string };
  bank: { enabled: boolean; bankName: string; holder: string; accountNumber: string; iban: string };
  cash: { enabled: boolean; note: string; noteAr: string };
}

/** A ready-made service in the dropdown. */
export interface CatalogService {
  id: string;
  title: string;
  description: string;
  /** Arabic name / description used on Arabic invoices. */
  titleAr: string;
  descriptionAr: string;
  icon: string;
  /** Default unit price (0 = enter it each time). */
  unitPrice: number;
}

export interface CustomerInfo {
  name: string;
  /** Contact person ("Attn: Mr. Ibrahim"). */
  attn: string;
  phone: string;
  email: string;
  address: string;
}

export interface ProjectInfo {
  name: string;
  address: string;
}

/** A service line: title, short description, icon, quantity × unit price. */
export interface LineItem {
  id: string;
  title: string;
  /** Short description under the title (several lines allowed). */
  details: string;
  /** Icon key from PDF_ICONS. */
  icon: string;
  quantity: number;
  unitPrice: number;
  /** quantity × unitPrice */
  amount: number;
}

export type ExtraCurrency = 'USD' | 'EGP';

/**
 * Items billed separately from the total (e.g. "Hosting & Domain (Annual)" in USD).
 * They are printed in their own table and are NOT added to the grand total.
 */
export interface ExtraSection {
  title: string;
  currency: ExtraCurrency;
  items: LineItem[];
  note: string;
}

export type DocLang = 'ar' | 'en';

export interface AppDocument {
  id: string;
  type: DocumentType;
  /** Language of the printed document (labels, layout direction). */
  lang: DocLang;
  number: string;
  /** Document date, ISO yyyy-mm-dd. */
  date: string;
  /** Invoice: payment due date. Quotation: valid until. ISO yyyy-mm-dd or ''. */
  dueDate: string;
  customer: CustomerInfo;
  project: ProjectInfo;
  items: LineItem[];
  subtotal: number;
  discount: number;
  taxEnabled: boolean;
  /** Percent, e.g. 14. Applied after the discount. */
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  extras: ExtraSection | null;
  notes: string;
  /** Quotations only (empty on invoices). */
  terms: string;
  validity: string;
  currency: Currency;
  companySnapshot: CompanySnapshot;
  createdAt: string;
  updatedAt: string;
}

export type Quotation = AppDocument & { type: 'quotation' };
export type Invoice = AppDocument & { type: 'invoice' };

/** Lightweight row in the unified `documents` store used for history search. */
export interface DocumentIndexEntry {
  id: string;
  type: DocumentType;
  number: string;
  customerName: string;
  projectName: string;
  date: string;
  grandTotal: number;
  createdAt: string;
  updatedAt: string;
}

export interface NumberCounter {
  /** `${prefix}-${year}`, e.g. `BZX-2026`. */
  key: string;
  type: DocumentType;
  year: number;
  last: number;
}

export interface MetaEntry {
  key: string;
  value: string;
}
