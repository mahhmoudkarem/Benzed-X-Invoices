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
  signature: SignatureSettings;
  capturedAt: string;
}

export interface CustomerInfo {
  name: string;
  /** Contact person ("Attn: Mr. Ibrahim"). */
  attn: string;
  phone: string;
}

export interface ProjectInfo {
  name: string;
  address: string;
}

/** A service line: bold title, optional bullet points (one per line) and an amount. */
export interface LineItem {
  id: string;
  title: string;
  /** Bullet points, one per line. */
  details: string;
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

export interface AppDocument {
  id: string;
  type: DocumentType;
  number: string;
  /** Document date, ISO yyyy-mm-dd. */
  date: string;
  customer: CustomerInfo;
  project: ProjectInfo;
  items: LineItem[];
  subtotal: number;
  discount: number;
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
