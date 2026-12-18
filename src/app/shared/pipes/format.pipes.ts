import { Pipe, PipeTransform, inject } from '@angular/core';
import { DocumentType } from '../../core/models/document.models';
import { DOCUMENT_TYPES } from '../../core/models/document-types';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatDateAr, formatDateEn } from '../utilities/date.utils';
import { formatMoney, formatQuantity } from '../utilities/number.utils';

// These pipes are impure so they follow the interface language when it changes.

/** 1250.5 → "1,250.50 ج.م" (Arabic) or "1,250.50 EGP" (English) */
@Pipe({ name: 'egp', pure: false })
export class EgpPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: number | null | undefined, withCurrency = true): string {
    const v = formatMoney(value ?? 0);
    return withCurrency ? `${v} ${this.i18n.isAr() ? 'ج.م' : 'EGP'}` : v;
  }
}

@Pipe({ name: 'qty' })
export class QuantityPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return formatQuantity(value ?? 0);
  }
}

/** yyyy-mm-dd or ISO timestamp → "26 نوفمبر 2026" / "26 Nov 2026" */
@Pipe({ name: 'arDate', pure: false })
export class ArDatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: string | null | undefined): string {
    if (!value) return '';
    return this.i18n.isAr() ? formatDateAr(value) : formatDateEn(value);
  }
}

@Pipe({ name: 'docType', pure: false })
export class DocTypePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: DocumentType): string {
    return this.i18n.t(DOCUMENT_TYPES[value]?.labelAr ?? '');
  }
}
