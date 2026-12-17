import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { LineItem } from '../../core/models/document.models';
import { createId } from './id.utils';
import { lineTotal, toNumber } from './number.utils';
import { guessServiceIcon } from './pdf-icons';

/** One editable service line. Numbers stay strings while editing (Arabic digits allowed). */
export type ItemGroup = FormGroup<{
  id: FormControl<string>;
  title: FormControl<string>;
  details: FormControl<string>;
  icon: FormControl<string>;
  quantity: FormControl<string>;
  unitPrice: FormControl<string>;
}>;

export type ItemsArray = FormArray<ItemGroup>;

export interface ItemValue {
  id?: string;
  title?: string;
  details?: string;
  icon?: string;
  quantity?: string;
  unitPrice?: string;
}

const str = (n: number | undefined | null, fallback = '') => (n === undefined || n === null ? fallback : String(n));

export function createItemGroup(item?: Partial<LineItem>): ItemGroup {
  const legacy = item && item.quantity === undefined && item.amount !== undefined;
  return new FormGroup({
    id: new FormControl(item?.id ?? createId(), { nonNullable: true }),
    title: new FormControl(item?.title ?? '', { nonNullable: true }),
    details: new FormControl(item?.details ?? '', { nonNullable: true }),
    icon: new FormControl(item?.icon ?? '', { nonNullable: true }),
    quantity: new FormControl(legacy ? '1' : str(item?.quantity, '1'), { nonNullable: true }),
    unitPrice: new FormControl(legacy ? str(item?.amount) : str(item?.unitPrice), { nonNullable: true }),
  });
}

export function isBlankItem(v: ItemValue): boolean {
  return !(v.title ?? '').trim() && !(v.details ?? '').trim() && !toNumber(v.unitPrice);
}

export function itemAmount(v: ItemValue): number {
  return lineTotal(toNumber(v.quantity), toNumber(v.unitPrice));
}

/** Form values → stored line items (blank rows dropped). */
export function toLineItems(values: ItemValue[]): LineItem[] {
  return values
    .filter((v) => !isBlankItem(v))
    .map((v) => {
      const quantity = toNumber(v.quantity);
      const unitPrice = toNumber(v.unitPrice);
      return {
        id: v.id || createId(),
        title: v.title ?? '',
        details: v.details ?? '',
        icon: v.icon || guessServiceIcon(v.title ?? ''),
        quantity,
        unitPrice,
        amount: lineTotal(quantity, unitPrice),
      };
    });
}
