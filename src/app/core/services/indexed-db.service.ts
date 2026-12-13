import { Injectable, signal } from '@angular/core';
import { DBSchema, IDBPDatabase, openDB } from 'idb';
import {
  CompanySettings,
  DocumentIndexEntry,
  AppDocument,
  Invoice,
  MetaEntry,
  NumberCounter,
  Quotation,
} from '../models/document.models';
import { Project, Worker, WorkerPayment } from '../models/project.models';

export const DB_NAME = 'benzedx-invoices';
/**
 * Schema version. Bump it and add a new `if (oldVersion < N)` block in
 * `upgrade` whenever stores or indexes change — never edit earlier blocks.
 */
export const DB_VERSION = 2;

export interface MscDbSchema extends DBSchema {
  companySettings: { key: string; value: CompanySettings };
  quotations: { key: string; value: Quotation; indexes: { number: string } };
  invoices: { key: string; value: Invoice; indexes: { number: string } };
  /** Unused (kept from the shared schema). */
  measurementStatements: { key: string; value: AppDocument; indexes: { number: string } };
  documents: {
    key: string;
    value: DocumentIndexEntry;
    indexes: { type: string; createdAt: string; number: string };
  };
  counters: { key: string; value: NumberCounter };
  meta: { key: string; value: MetaEntry };
  // v2 — projects & worker payments
  projects: { key: string; value: Project };
  workers: { key: string; value: Worker; indexes: { projectId: string } };
  payments: {
    key: string;
    value: WorkerPayment;
    indexes: { projectId: string; workerId: string; projectDate: [string, string] };
  };
}

export type MscStoreName =
  | 'companySettings'
  | 'quotations'
  | 'invoices'
  | 'measurementStatements'
  | 'documents'
  | 'counters'
  | 'meta'
  | 'projects'
  | 'workers'
  | 'payments';

export const ALL_STORES: MscStoreName[] = [
  'companySettings',
  'quotations',
  'invoices',
  'measurementStatements',
  'documents',
  'counters',
  'meta',
  'projects',
  'workers',
  'payments',
];

export class StorageError extends Error {
  constructor(
    message: string,
    override readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

@Injectable({ providedIn: 'root' })
export class IndexedDbService {
  private dbPromise: Promise<IDBPDatabase<MscDbSchema>> | null = null;

  /** Set when the browser blocks / loses the database; shown as a banner in the shell. */
  readonly fatalError = signal<string | null>(null);

  db(): Promise<IDBPDatabase<MscDbSchema>> {
    if (!this.dbPromise) {
      this.dbPromise = this.open().catch((err) => {
        this.dbPromise = null;
        throw err;
      });
    }
    return this.dbPromise;
  }

  private async open(): Promise<IDBPDatabase<MscDbSchema>> {
    if (typeof indexedDB === 'undefined') {
      throw new StorageError(
        'المتصفح لا يدعم التخزين المحلي (IndexedDB). استخدم متصفحاً حديثاً مثل Chrome أو Edge أو Safari، وتأكد أنك لست في وضع التصفح الخاص.',
      );
    }
    try {
      const db = await openDB<MscDbSchema>(DB_NAME, DB_VERSION, {
        upgrade(database, oldVersion) {
          if (oldVersion < 1) {
            database.createObjectStore('companySettings', { keyPath: 'id' });
            for (const name of ['quotations', 'invoices', 'measurementStatements'] as const) {
              const store = database.createObjectStore(name, { keyPath: 'id' });
              store.createIndex('number', 'number', { unique: true });
            }
            const docs = database.createObjectStore('documents', { keyPath: 'id' });
            docs.createIndex('type', 'type');
            docs.createIndex('createdAt', 'createdAt');
            docs.createIndex('number', 'number');
            database.createObjectStore('counters', { keyPath: 'key' });
            database.createObjectStore('meta', { keyPath: 'key' });
          }
          if (oldVersion < 2) {
            database.createObjectStore('projects', { keyPath: 'id' });
            const workers = database.createObjectStore('workers', { keyPath: 'id' });
            workers.createIndex('projectId', 'projectId');
            const payments = database.createObjectStore('payments', { keyPath: 'id' });
            payments.createIndex('projectId', 'projectId');
            payments.createIndex('workerId', 'workerId');
            payments.createIndex('projectDate', ['projectId', 'date']);
          }
        },
        blocked: () => {
          this.fatalError.set('يوجد تبويب آخر مفتوح بإصدار قديم من التطبيق. أغلق التبويبات الأخرى ثم أعد تحميل الصفحة.');
        },
        blocking: () => {
          // A newer version of the app wants to upgrade the schema: release our connection.
          void this.dbPromise?.then((d) => d.close());
          this.dbPromise = null;
          this.fatalError.set('تم تحديث التطبيق في تبويب آخر. أعد تحميل الصفحة للمتابعة.');
        },
        terminated: () => {
          this.dbPromise = null;
          this.fatalError.set('انقطع الاتصال بقاعدة البيانات المحلية بشكل غير متوقع. أعد تحميل الصفحة.');
        },
      });
      void this.requestPersistence();
      return db;
    } catch (err) {
      throw new StorageError('تعذر فتح قاعدة البيانات المحلية. أعد تحميل الصفحة، وإن تكررت المشكلة تحقق من مساحة التخزين في الجهاز.', err);
    }
  }

  /** Ask the browser not to evict our data under storage pressure. */
  private async requestPersistence(): Promise<void> {
    try {
      if (navigator.storage?.persist && !(await navigator.storage.persisted())) {
        await navigator.storage.persist();
      }
    } catch {
      /* not supported — data is still stored, just "best effort" */
    }
  }

  async getMeta(key: string): Promise<string | null> {
    const db = await this.db();
    return (await db.get('meta', key))?.value ?? null;
  }

  async setMeta(key: string, value: string): Promise<void> {
    const db = await this.db();
    await db.put('meta', { key, value });
  }
}
