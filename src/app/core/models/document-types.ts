import { DocumentType } from './document.models';

export type DocumentStoreName = 'quotations' | 'invoices';

export interface DocumentTypeMeta {
  type: DocumentType;
  store: DocumentStoreName;
  prefix: string;
  /** Arabic UI name, e.g. "عرض سعر". */
  labelAr: string;
  pluralAr: string;
  /** "عرض سعر جديد" / "فاتورة جديدة" */
  newLabelAr: string;
  /** English title printed on the PDF. */
  titleEn: string;
  route: string;
}

export const DOCUMENT_TYPES: Record<DocumentType, DocumentTypeMeta> = {
  quotation: {
    type: 'quotation',
    store: 'quotations',
    prefix: 'BZX-Q',
    labelAr: 'عرض سعر',
    pluralAr: 'عروض الأسعار',
    newLabelAr: 'عرض سعر جديد',
    titleEn: 'QUOTATION',
    route: '/quotations',
  },
  invoice: {
    type: 'invoice',
    store: 'invoices',
    prefix: 'BZX',
    labelAr: 'فاتورة',
    pluralAr: 'الفواتير',
    newLabelAr: 'فاتورة جديدة',
    titleEn: 'INVOICE',
    route: '/invoices',
  },
};

export const DOCUMENT_TYPE_LIST: DocumentType[] = ['invoice', 'quotation'];

export function isDocumentType(value: unknown): value is DocumentType {
  return value === 'quotation' || value === 'invoice';
}
