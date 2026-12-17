import { Injectable, inject } from '@angular/core';
import {
  AppDocument,
  CompanySettings,
  DocumentType,
  Invoice,
  NumberCounter,
  Quotation,
} from '../models/document.models';
import { Project, Worker, WorkerPayment } from '../models/project.models';
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LIST, isDocumentType } from '../models/document-types';
import { ALL_STORES, IndexedDbService } from './indexed-db.service';
import { CompanySettingsService } from './company-settings.service';
import { DocumentService } from './document.service';
import { ProjectsService } from './projects.service';
import { todayIso } from '../../shared/utilities/date.utils';

export const BACKUP_APP_ID = 'benzedx-invoices';
/** v2 adds projects, workers and payments. v1 files are still accepted. */
export const BACKUP_SCHEMA_VERSION = 2;
export const LAST_BACKUP_META_KEY = 'lastBackupAt';

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  schemaVersion: number;
  exportedAt: string;
  data: {
    companySettings: CompanySettings | null;
    quotations: Quotation[];
    invoices: Invoice[];
    counters: NumberCounter[];
    projects: Project[];
    workers: Worker[];
    payments: WorkerPayment[];
  };
}

export interface ImportResult {
  imported: number;
  skipped: string[];
  projects: number;
  payments: number;
  settingsRestored: boolean;
}

export class BackupValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupValidationError';
  }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

@Injectable({ providedIn: 'root' })
export class BackupService {
  private readonly idb = inject(IndexedDbService);
  private readonly settings = inject(CompanySettingsService);
  private readonly documents = inject(DocumentService);
  private readonly projects = inject(ProjectsService);

  async createBackup(): Promise<BackupFile> {
    const db = await this.idb.db();
    const tx = db.transaction(['companySettings', 'quotations', 'invoices', 'counters', 'projects', 'workers', 'payments'], 'readonly');
    const [companySettings, quotations, invoices, counters, projects, workers, payments] = await Promise.all([
      tx.objectStore('companySettings').get('company'),
      tx.objectStore('quotations').getAll(),
      tx.objectStore('invoices').getAll(),
      tx.objectStore('counters').getAll(),
      tx.objectStore('projects').getAll(),
      tx.objectStore('workers').getAll(),
      tx.objectStore('payments').getAll(),
    ]);
    await tx.done;
    return {
      app: BACKUP_APP_ID,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: { companySettings: companySettings ?? null, quotations, invoices, counters, projects, workers, payments },
    };
  }

  async exportBlob(): Promise<{ blob: Blob; fileName: string; count: number }> {
    const backup = await this.createBackup();
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    await this.idb.setMeta(LAST_BACKUP_META_KEY, backup.exportedAt);
    const count = backup.data.quotations.length + backup.data.invoices.length;
    return { blob, fileName: `BenzedX-backup-${todayIso()}.json`, count };
  }

  /** Parses and validates a backup file. Throws BackupValidationError with an Arabic message. */
  parse(text: string): BackupFile {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new BackupValidationError('الملف ليس ملف نسخة احتياطية صالحاً (JSON تالف).');
    }
    if (!isObj(raw) || raw['app'] !== BACKUP_APP_ID || !isObj(raw['data'])) {
      throw new BackupValidationError('هذا الملف ليس نسخة احتياطية من تطبيق فواتير Benzed X.');
    }
    const version = raw['schemaVersion'];
    if (!isNum(version) || version > BACKUP_SCHEMA_VERSION) {
      throw new BackupValidationError('هذه النسخة الاحتياطية من إصدار أحدث من التطبيق. حدّث التطبيق ثم أعد المحاولة.');
    }
    const data = raw['data'] as Record<string, unknown>;
    const docs: Record<'quotations' | 'invoices', AppDocument[]> = { quotations: [], invoices: [] };
    for (const type of DOCUMENT_TYPE_LIST) {
      const store = DOCUMENT_TYPES[type].store;
      const list = data[store] ?? [];
      if (!Array.isArray(list)) throw new BackupValidationError(`بيانات ${DOCUMENT_TYPES[type].pluralAr} في الملف غير صالحة.`);
      list.forEach((d, i) => {
        const problem = this.validateDocument(d, type);
        if (problem) {
          throw new BackupValidationError(`${DOCUMENT_TYPES[type].labelAr} رقم ${i + 1} في الملف غير صالح: ${problem}`);
        }
        docs[store].push(d as AppDocument);
      });
    }
    const settingsRaw = data['companySettings'];
    let companySettings: CompanySettings | null = null;
    if (settingsRaw != null) {
      if (!isObj(settingsRaw) || !isStr(settingsRaw['nameEn'])) {
        throw new BackupValidationError('بيانات إعدادات الشركة في الملف غير صالحة.');
      }
      companySettings = this.settings.withDefaults(settingsRaw as Partial<CompanySettings>);
    }
    const countersRaw = Array.isArray(data['counters']) ? data['counters'] : [];
    const counters = countersRaw.filter(
      (c): c is NumberCounter =>
        isObj(c) && isStr(c['key']) && isDocumentType(c['type']) && isNum(c['year']) && isNum(c['last']),
    );
    const list = (key: string): unknown[] => {
      const v = data[key] ?? [];
      if (!Array.isArray(v)) throw new BackupValidationError('بيانات المشاريع في الملف غير صالحة.');
      return v;
    };
    const projects = list('projects').filter(
      (p) => isObj(p) && isStr(p['id']) && isStr(p['name']),
    ).map((p) => ({ location: '', notes: '', createdAt: '', updatedAt: '', ...(p as object) }) as Project);
    const projectIds = new Set(projects.map((p) => p.id));
    const workers = list('workers').filter(
      (w) => isObj(w) && isStr(w['id']) && isStr(w['name']) && isStr(w['projectId']) && projectIds.has(w['projectId']),
    ).map((w) => ({ phone: '', dailyRate: 0, createdAt: '', ...(w as object) }) as Worker);
    const workerIds = new Set(workers.map((w) => w.id));
    const payments = list('payments').filter(
      (p) =>
        isObj(p) && isStr(p['id']) && isStr(p['workerId']) && workerIds.has(p['workerId']) && isStr(p['projectId']) && isStr(p['date']) && isNum(p['amount']),
    ).map((p) => ({ note: '', createdAt: '', ...(p as object) }) as WorkerPayment);
    return {
      app: BACKUP_APP_ID,
      schemaVersion: version,
      exportedAt: isStr(raw['exportedAt']) ? raw['exportedAt'] : '',
      data: {
        companySettings,
        quotations: docs.quotations as Quotation[],
        invoices: docs.invoices as Invoice[],
        counters,
        projects,
        workers,
        payments,
      },
    };
  }

  private validateDocument(d: unknown, type: DocumentType): string | null {
    if (!isObj(d)) return 'ليس كائناً';
    if (d['type'] !== type) return 'نوع المستند غير مطابق';
    if (!isStr(d['id']) || !d['id']) return 'المعرف مفقود';
    if (!isStr(d['number']) || !d['number']) return 'رقم المستند مفقود';
    if (!isStr(d['date'])) return 'التاريخ مفقود';
    if (!isObj(d['customer']) || !isStr(d['customer']['name'])) return 'بيانات العميل مفقودة';
    if (!isObj(d['project'])) return 'بيانات المشروع مفقودة';
    if (!isObj(d['companySnapshot'])) return 'نسخة بيانات الشركة مفقودة';
    if (!Array.isArray(d['items'])) return 'البنود مفقودة';
    for (const item of d['items']) {
      if (!isObj(item)) return 'بند غير صالح';
      if (!isStr(item['title']) || !(isNum(item['amount']) || isNum(item['unitPrice']))) {
        return 'قيمة رقمية غير صالحة في البنود';
      }
    }
    return null;
  }

  /**
   * replace: wipes local data and restores the backup exactly.
   * merge: adds documents that do not exist yet (same id or number are skipped), keeps current settings.
   */
  async restore(backup: BackupFile, mode: 'replace' | 'merge'): Promise<ImportResult> {
    const db = await this.idb.db();
    const tx = db.transaction(ALL_STORES, 'readwrite');
    tx.done.catch(() => undefined);
    const result: ImportResult = { imported: 0, skipped: [], settingsRestored: false, projects: 0, payments: 0 };
    try {
      if (mode === 'replace') {
        for (const name of ALL_STORES) {
          if (name !== 'meta') await tx.objectStore(name).clear();
        }
        if (backup.data.companySettings) {
          await tx.objectStore('companySettings').put(backup.data.companySettings);
          result.settingsRestored = true;
        }
      }
      for (const type of DOCUMENT_TYPE_LIST) {
        const storeName = DOCUMENT_TYPES[type].store;
        const store = tx.objectStore(storeName);
        for (const raw of backup.data[storeName] as AppDocument[]) {
          const doc = this.documents.normalizeImported(raw);
          if (mode === 'merge') {
            const byId = await store.get(doc.id);
            const byNumber = await store.index('number').getKey(doc.number);
            if (byId || byNumber !== undefined) {
              result.skipped.push(doc.number);
              continue;
            }
          }
          await store.put(doc as never);
          await tx.objectStore('documents').put(this.documents.toIndex(doc));
          result.imported++;
        }
      }
      for (const [store, rows] of [
        ['projects', backup.data.projects],
        ['workers', backup.data.workers],
        ['payments', backup.data.payments],
      ] as const) {
        const os = tx.objectStore(store);
        for (const row of rows) {
          if (mode === 'merge' && (await os.getKey(row.id)) !== undefined) continue;
          await os.put(row as never);
          if (store === 'projects') result.projects++;
          if (store === 'payments') result.payments++;
        }
      }
      const counters = tx.objectStore('counters');
      for (const c of backup.data.counters) {
        const current = await counters.get(c.key);
        if (!current || current.last < c.last) await counters.put(c);
      }
      await tx.done;
    } catch (err) {
      try {
        tx.abort();
      } catch {
        /* finished */
      }
      throw new BackupValidationError('تعذر استيراد النسخة الاحتياطية، ولم يتم تغيير أي بيانات.' + (err instanceof Error ? ` (${err.message})` : ''));
    }
    await this.settings.load();
    this.documents.revision.update((v) => v + 1);
    this.projects.revision.update((v) => v + 1);
    return result;
  }
}
