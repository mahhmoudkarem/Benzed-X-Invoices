import { Injectable, inject, signal } from '@angular/core';
import { AppDocument, DocumentIndexEntry, DocumentType, ExtraSection, LineItem } from '../models/document.models';
import { DOCUMENT_TYPES } from '../models/document-types';
import { IndexedDbService, StorageError } from './indexed-db.service';
import { DocumentNumberingService } from './document-numbering.service';
import { lineTotal, roundMoney, sumMoney } from '../../shared/utilities/number.utils';
import { guessServiceIcon } from '../../shared/utilities/pdf-icons';
import { createId } from '../../shared/utilities/id.utils';

export class DuplicateNumberError extends Error {
  constructor(readonly number: string) {
    super(`رقم المستند ${number} مستخدم بالفعل. اختر رقماً آخر.`);
    this.name = 'DuplicateNumberError';
  }
}

@Injectable({ providedIn: 'root' })
export class DocumentService {
  private readonly idb = inject(IndexedDbService);
  private readonly numbering = inject(DocumentNumberingService);

  /** Bumped after every write so lists (dashboard, history) can refresh. */
  readonly revision = signal(0);

  async listIndex(): Promise<DocumentIndexEntry[]> {
    const db = await this.idb.db();
    const all = await db.getAll('documents');
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async get(type: DocumentType, id: string): Promise<AppDocument | undefined> {
    const db = await this.idb.db();
    const doc = (await db.get(DOCUMENT_TYPES[type].store, id)) as AppDocument | undefined;
    return doc && !doc.lang ? { ...doc, lang: 'en' } : doc;
  }

  async isNumberTaken(type: DocumentType, number: string, excludeId?: string): Promise<boolean> {
    const db = await this.idb.db();
    const key = await db.getKeyFromIndex(DOCUMENT_TYPES[type].store, 'number', number.trim());
    return key !== undefined && key !== excludeId;
  }

  /**
   * Inserts or updates a document. Totals are recalculated here so stored data
   * is always consistent. The company snapshot is set once on creation and
   * never replaced on edit.
   */
  async save(doc: AppDocument): Promise<AppDocument> {
    const normalized = this.normalize(doc);
    const meta = DOCUMENT_TYPES[normalized.type];
    const db = await this.idb.db();
    const tx = db.transaction([meta.store, 'documents', 'counters'], 'readwrite');
    // Aborting on validation errors rejects tx.done; handle it so it is not reported as unhandled.
    tx.done.catch(() => undefined);
    try {
      const store = tx.objectStore(meta.store);
      const existingKey = await store.index('number').getKey(normalized.number);
      if (existingKey !== undefined && existingKey !== normalized.id) {
        throw new DuplicateNumberError(normalized.number);
      }
      const previous = (await store.get(normalized.id)) as AppDocument | undefined;
      if (previous) {
        normalized.createdAt = previous.createdAt;
        normalized.companySnapshot = previous.companySnapshot;
      }
      await store.put(normalized as never);
      await tx.objectStore('documents').put(this.toIndex(normalized));

      const counters = tx.objectStore('counters');
      const parsed = this.numbering.parse(normalized.type, normalized.number);
      if (parsed) {
        const current = await counters.get(this.numbering.counterKey(normalized.type, parsed.year));
        const advanced = this.numbering.advancedCounter(normalized.type, normalized.number, current);
        if (advanced) await counters.put(advanced);
      }
      await tx.done;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        /* already finished */
      }
      if (err instanceof DuplicateNumberError) throw err;
      if (err instanceof DOMException && err.name === 'ConstraintError') {
        throw new DuplicateNumberError(normalized.number);
      }
      if (err instanceof DOMException && err.name === 'QuotaExceededError') {
        throw new StorageError('مساحة التخزين في الجهاز ممتلئة. احذف بعض المستندات القديمة بعد عمل نسخة احتياطية.', err);
      }
      throw new StorageError('تعذر حفظ المستند. حاول مرة أخرى.', err);
    }
    this.revision.update((v) => v + 1);
    return normalized;
  }

  async delete(type: DocumentType, id: string): Promise<void> {
    const db = await this.idb.db();
    const tx = db.transaction([DOCUMENT_TYPES[type].store, 'documents'], 'readwrite');
    await Promise.all([tx.objectStore(DOCUMENT_TYPES[type].store).delete(id), tx.objectStore('documents').delete(id), tx.done]);
    this.revision.update((v) => v + 1);
  }

  toIndex(doc: AppDocument): DocumentIndexEntry {
    return {
      id: doc.id,
      type: doc.type,
      number: doc.number,
      customerName: doc.customer.name,
      projectName: doc.project.name,
      date: doc.date,
      grandTotal: doc.grandTotal,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  /** Prepares a document coming from a backup file: fills missing optional fields, keeps timestamps. */
  normalizeImported(doc: AppDocument): AppDocument {
    const createdAt = doc.createdAt || new Date().toISOString();
    const c = doc.customer ?? ({} as AppDocument['customer']);
    return this.normalize(
      {
        ...doc,
        customer: { name: c.name ?? '', attn: c.attn ?? '', phone: c.phone ?? '', email: c.email ?? '', address: c.address ?? '' },
        project: { name: doc.project?.name ?? '', address: doc.project?.address ?? '' },
        dueDate: doc.dueDate ?? '',
        notes: doc.notes ?? '',
        terms: doc.terms ?? '',
        validity: doc.validity ?? '',
        discount: doc.discount ?? 0,
        taxEnabled: doc.taxEnabled ?? false,
        taxRate: doc.taxRate ?? 0,
        extras: doc.extras ?? null,
        createdAt,
      },
      doc.updatedAt || createdAt,
    );
  }

  /** Trims text and recalculates line totals, discount, tax and grand total. */
  normalize(doc: AppDocument, updatedAt = new Date().toISOString()): AppDocument {
    const items = this.cleanItems(doc.items);
    const subtotal = sumMoney(items.map((i) => i.amount));
    const discount = Math.min(subtotal, roundMoney(Math.max(0, doc.discount || 0)));
    const taxRate = Math.max(0, Number(doc.taxRate) || 0);
    const taxEnabled = !!doc.taxEnabled && taxRate > 0;
    const taxAmount = taxEnabled ? roundMoney(((subtotal - discount) * taxRate) / 100) : 0;
    const c = doc.customer;
    return {
      ...doc,
      lang: doc.lang === 'ar' ? 'ar' : 'en',
      number: doc.number.trim(),
      dueDate: doc.dueDate ?? '',
      customer: {
        name: c.name.trim(),
        attn: (c.attn ?? '').trim(),
        phone: (c.phone ?? '').trim(),
        email: (c.email ?? '').trim(),
        address: (c.address ?? '').trim(),
      },
      project: { name: doc.project.name.trim(), address: doc.project.address.trim() },
      items,
      subtotal,
      discount,
      taxEnabled,
      taxRate: taxEnabled ? taxRate : 0,
      taxAmount,
      grandTotal: roundMoney(subtotal - discount + taxAmount),
      extras: this.cleanExtras(doc.extras),
      notes: doc.notes.trim(),
      terms: (doc.terms ?? '').trim(),
      validity: (doc.validity ?? '').trim(),
      currency: 'EGP',
      createdAt: doc.createdAt || updatedAt,
      updatedAt,
    };
  }

  private cleanItems(items: LineItem[]): LineItem[] {
    return (items ?? []).map((i) => {
      // Older documents stored only an amount: treat them as 1 × amount.
      const legacy = (i as Partial<LineItem>).quantity === undefined;
      const quantity = legacy ? 1 : Math.max(0, Number(i.quantity) || 0);
      const unitPrice = roundMoney(legacy ? Number(i.amount) || 0 : Number(i.unitPrice) || 0);
      return {
        id: i.id || createId(),
        title: (i.title ?? '').trim(),
        details: (i.details ?? '')
          .split('\n')
          .map((l) => l.replace(/^\s*[-•*·]\s*/, '').trim())
          .filter(Boolean)
          .join('\n'),
        icon: i.icon || guessServiceIcon(i.title ?? ''),
        quantity,
        unitPrice,
        amount: lineTotal(quantity, unitPrice),
      };
    });
  }

  private cleanExtras(extras: ExtraSection | null | undefined): ExtraSection | null {
    if (!extras) return null;
    const items = this.cleanItems(extras.items).filter((i) => i.title || i.amount);
    if (!items.length) return null;
    return {
      title: (extras.title ?? '').trim(),
      currency: extras.currency === 'EGP' ? 'EGP' : 'USD',
      items,
      note: (extras.note ?? '').trim(),
    };
  }
}
