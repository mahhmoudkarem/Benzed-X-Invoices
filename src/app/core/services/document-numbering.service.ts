import { Injectable, inject } from '@angular/core';
import { DocumentType, NumberCounter } from '../models/document.models';
import { DOCUMENT_TYPES } from '../models/document-types';
import { IndexedDbService } from './indexed-db.service';

export interface ParsedNumber {
  prefix: string;
  year: number;
  sequence: number;
}

/**
 * Independent sequences per document type and year: QUO-2026-001, INV-2026-001, MS-2026-001.
 * The counter is stored separately, so numbers are never reused after a deletion.
 */
@Injectable({ providedIn: 'root' })
export class DocumentNumberingService {
  private readonly idb = inject(IndexedDbService);

  counterKey(type: DocumentType, year: number): string {
    return `${DOCUMENT_TYPES[type].prefix}-${year}`;
  }

  format(type: DocumentType, year: number, sequence: number): string {
    return `${DOCUMENT_TYPES[type].prefix}-${year}-${String(sequence).padStart(3, '0')}`;
  }

  parse(type: DocumentType, number: string): ParsedNumber | null {
    const prefix = DOCUMENT_TYPES[type].prefix;
    const m = new RegExp(`^${prefix}-(\\d{4})-(\\d{1,6})$`).exec((number ?? '').trim());
    return m ? { prefix, year: Number(m[1]), sequence: Number(m[2]) } : null;
  }

  /** Suggests the next number without reserving it. */
  async next(type: DocumentType, year = new Date().getFullYear()): Promise<string> {
    const db = await this.idb.db();
    const counter = await db.get('counters', this.counterKey(type, year));
    const numbers = await db.getAllKeysFromIndex(DOCUMENT_TYPES[type].store, 'number');
    let highest = counter?.last ?? 0;
    for (const n of numbers) {
      const parsed = this.parse(type, String(n));
      if (parsed && parsed.year === year) highest = Math.max(highest, parsed.sequence);
    }
    return this.format(type, year, highest + 1);
  }

  /**
   * Counter value after saving `number` (null if it does not follow the pattern).
   * Called inside the save transaction.
   */
  advancedCounter(type: DocumentType, number: string, current: NumberCounter | undefined): NumberCounter | null {
    const parsed = this.parse(type, number);
    if (!parsed) return null;
    const last = Math.max(current?.last ?? 0, parsed.sequence);
    if (current && current.last === last) return null;
    return { key: this.counterKey(type, parsed.year), type, year: parsed.year, last };
  }
}
