import { Pipe, PipeTransform } from '@angular/core';
import { DocumentType } from '../../core/models/document.models';
import { DOCUMENT_TYPES } from '../../core/models/document-types';
import { formatDateAr } from '../utilities/date.utils';
import { formatMoney, formatQuantity } from '../utilities/number.utils';

/** 1250.5 → "1,250.50 ج.م" */
@Pipe({ name: 'egp' })
export class EgpPipe implements PipeTransform {
  transform(value: number | null | undefined, withCurrency = true): string {
    const v = formatMoney(value ?? 0);
    return withCurrency ? `${v} ج.م` : v;
  }
}

@Pipe({ name: 'qty' })
export class QuantityPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return formatQuantity(value ?? 0);
  }
}

/** yyyy-mm-dd or ISO timestamp → "26 نوفمبر 2026" */
@Pipe({ name: 'arDate' })
export class ArDatePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return value ? formatDateAr(value) : '';
  }
}

@Pipe({ name: 'docType' })
export class DocTypePipe implements PipeTransform {
  transform(value: DocumentType): string {
    return DOCUMENT_TYPES[value]?.labelAr ?? '';
  }
}
