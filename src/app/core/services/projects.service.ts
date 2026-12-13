import { Injectable, inject, signal } from '@angular/core';
import { Project, Worker, WorkerPayment, WorkerWeekSummary } from '../models/project.models';
import { IndexedDbService, StorageError } from './indexed-db.service';
import { createId } from '../../shared/utilities/id.utils';
import { roundMoney, sumMoney } from '../../shared/utilities/number.utils';
import { isValidIsoDate } from '../../shared/utilities/date.utils';

export interface ProjectOverview {
  project: Project;
  workerCount: number;
  /** Total paid in the requested period. */
  periodTotal: number;
}

/** Projects, their workers and the money paid to each worker (all in IndexedDB). */
@Injectable({ providedIn: 'root' })
export class ProjectsService {
  private readonly idb = inject(IndexedDbService);

  /** Bumped after every write so open pages refresh. */
  readonly revision = signal(0);

  private changed(): void {
    this.revision.update((v) => v + 1);
  }

  // ---------- projects ----------

  async listProjects(): Promise<Project[]> {
    const db = await this.idb.db();
    return (await db.getAll('projects')).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Every project with its worker count and the total paid between `from` and `to`. */
  async overview(from: string, to: string): Promise<ProjectOverview[]> {
    const db = await this.idb.db();
    const [projects, workers, payments] = await Promise.all([
      db.getAll('projects'),
      db.getAll('workers'),
      db.getAll('payments'),
    ]);
    return projects
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((project) => ({
        project,
        workerCount: workers.filter((w) => w.projectId === project.id).length,
        periodTotal: sumMoney(
          payments.filter((p) => p.projectId === project.id && p.date >= from && p.date <= to).map((p) => p.amount),
        ),
      }));
  }

  async getProject(id: string): Promise<Project | undefined> {
    const db = await this.idb.db();
    return db.get('projects', id);
  }

  async saveProject(input: { id?: string; name: string; location?: string; notes?: string }): Promise<Project> {
    const name = input.name.trim();
    if (!name) throw new Error('اسم المشروع مطلوب.');
    const db = await this.idb.db();
    const now = new Date().toISOString();
    const existing = input.id ? await db.get('projects', input.id) : undefined;
    const project: Project = {
      id: existing?.id ?? createId(),
      name,
      location: (input.location ?? existing?.location ?? '').trim(),
      notes: (input.notes ?? existing?.notes ?? '').trim(),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await this.write(() => db.put('projects', project));
    this.changed();
    return project;
  }

  /** Deletes the project with all its workers and payments. */
  async deleteProject(id: string): Promise<void> {
    const db = await this.idb.db();
    const tx = db.transaction(['projects', 'workers', 'payments'], 'readwrite');
    tx.done.catch(() => undefined);
    const workerKeys = await tx.objectStore('workers').index('projectId').getAllKeys(id);
    const paymentKeys = await tx.objectStore('payments').index('projectId').getAllKeys(id);
    await Promise.all([
      tx.objectStore('projects').delete(id),
      ...workerKeys.map((k) => tx.objectStore('workers').delete(k)),
      ...paymentKeys.map((k) => tx.objectStore('payments').delete(k)),
    ]);
    await tx.done;
    this.changed();
  }

  // ---------- workers ----------

  async listWorkers(projectId: string): Promise<Worker[]> {
    const db = await this.idb.db();
    const list = await db.getAllFromIndex('workers', 'projectId', projectId);
    return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  async saveWorker(input: { id?: string; projectId: string; name: string; phone?: string; dailyRate?: number }): Promise<Worker> {
    const name = input.name.trim();
    if (!name) throw new Error('اسم العامل مطلوب.');
    const db = await this.idb.db();
    const existing = input.id ? await db.get('workers', input.id) : undefined;
    const others = await db.getAllFromIndex('workers', 'projectId', input.projectId);
    if (others.some((w) => w.id !== existing?.id && w.name.trim() === name)) {
      throw new Error(`يوجد عامل باسم «${name}» في هذا المشروع بالفعل.`);
    }
    const worker: Worker = {
      id: existing?.id ?? createId(),
      projectId: input.projectId,
      name,
      phone: (input.phone ?? existing?.phone ?? '').trim(),
      dailyRate: roundMoney(Math.max(0, input.dailyRate ?? existing?.dailyRate ?? 0)),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await this.write(() => db.put('workers', worker));
    await this.touchProject(input.projectId);
    this.changed();
    return worker;
  }

  /** Deletes a worker and every payment recorded for them. */
  async deleteWorker(worker: Worker): Promise<void> {
    const db = await this.idb.db();
    const tx = db.transaction(['workers', 'payments'], 'readwrite');
    tx.done.catch(() => undefined);
    const keys = await tx.objectStore('payments').index('workerId').getAllKeys(worker.id);
    await Promise.all([tx.objectStore('workers').delete(worker.id), ...keys.map((k) => tx.objectStore('payments').delete(k))]);
    await tx.done;
    this.changed();
  }

  // ---------- payments ----------

  async listPayments(projectId: string, from: string, to: string): Promise<WorkerPayment[]> {
    const db = await this.idb.db();
    const range = IDBKeyRange.bound([projectId, from], [projectId, to]);
    const list = await db.getAllFromIndex('payments', 'projectDate', range);
    return list.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  }

  async savePayment(input: {
    id?: string;
    projectId: string;
    workerId: string;
    date: string;
    amount: number;
    note?: string;
  }): Promise<WorkerPayment> {
    if (!isValidIsoDate(input.date)) throw new Error('اختر تاريخاً صحيحاً.');
    const amount = roundMoney(input.amount);
    if (!(amount > 0)) throw new Error('اكتب مبلغاً أكبر من صفر.');
    const db = await this.idb.db();
    const existing = input.id ? await db.get('payments', input.id) : undefined;
    const payment: WorkerPayment = {
      id: existing?.id ?? createId(),
      projectId: input.projectId,
      workerId: input.workerId,
      date: input.date,
      amount,
      note: (input.note ?? '').trim(),
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    await this.write(() => db.put('payments', payment));
    await this.touchProject(input.projectId);
    this.changed();
    return payment;
  }

  async deletePayment(id: string): Promise<void> {
    const db = await this.idb.db();
    await db.delete('payments', id);
    this.changed();
  }

  /** Per-worker totals for each day in `dates` (contiguous yyyy-mm-dd list). */
  summarize(workers: Worker[], payments: WorkerPayment[], dates: string[]): WorkerWeekSummary[] {
    return workers.map((worker) => {
      const mine = payments.filter((p) => p.workerId === worker.id);
      const perDay = dates.map((d) => sumMoney(mine.filter((p) => p.date === d).map((p) => p.amount)));
      return { worker, perDay, total: sumMoney(mine.map((p) => p.amount)), payments: mine };
    });
  }

  private async touchProject(projectId: string): Promise<void> {
    const db = await this.idb.db();
    const project = await db.get('projects', projectId);
    if (project) await db.put('projects', { ...project, updatedAt: new Date().toISOString() });
  }

  private async write<T>(op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (err) {
      if (err instanceof DOMException && err.name === 'QuotaExceededError') {
        throw new StorageError('مساحة التخزين في الجهاز ممتلئة. اعمل نسخة احتياطية واحذف بيانات قديمة.', err);
      }
      throw new StorageError('تعذر الحفظ. حاول مرة أخرى.', err);
    }
  }
}
