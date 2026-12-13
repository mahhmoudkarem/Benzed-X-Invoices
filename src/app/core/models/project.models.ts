/** A site / job the company is working on. Workers and their payments belong to one project. */
export interface Project {
  id: string;
  name: string;
  location: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

/** A worker on a project. The same person on two projects is two records (separate weekly accounts). */
export interface Worker {
  id: string;
  projectId: string;
  name: string;
  phone: string;
  /** Usual daily amount, used to pre-fill new payments (0 = none). */
  dailyRate: number;
  createdAt: string;
}

/** Money paid to a worker on a given day. */
export interface WorkerPayment {
  id: string;
  projectId: string;
  workerId: string;
  /** yyyy-mm-dd */
  date: string;
  amount: number;
  note: string;
  createdAt: string;
}

/** Totals for one worker over a period. */
export interface WorkerWeekSummary {
  worker: Worker;
  /** One total per day of the period, in order. */
  perDay: number[];
  total: number;
  payments: WorkerPayment[];
}
