import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { LineItem } from '../../core/models/document.models';
import { createId } from './id.utils';
import { toNumber } from './number.utils';

/** One editable service line. The amount stays a string while editing (Arabic digits allowed). */
export type ItemGroup = FormGroup<{
  id: FormControl<string>;
  title: FormControl<string>;
  details: FormControl<string>;
  amount: FormControl<string>;
}>;

export type ItemsArray = FormArray<ItemGroup>;

export interface ItemValue {
  id?: string;
  title?: string;
  details?: string;
  amount?: string;
}

export function createItemGroup(item?: Partial<LineItem>): ItemGroup {
  return new FormGroup({
    id: new FormControl(item?.id ?? createId(), { nonNullable: true }),
    title: new FormControl(item?.title ?? '', { nonNullable: true }),
    details: new FormControl(item?.details ?? '', { nonNullable: true }),
    amount: new FormControl(item?.amount === undefined || item?.amount === null ? '' : String(item.amount), {
      nonNullable: true,
    }),
  });
}

export function isBlankItem(v: ItemValue): boolean {
  return !(v.title ?? '').trim() && !(v.details ?? '').trim() && !toNumber(v.amount);
}

export function itemAmount(v: ItemValue): number {
  return toNumber(v.amount);
}

/** Form values → stored line items (blank rows dropped). */
export function toLineItems(values: ItemValue[]): LineItem[] {
  return values
    .filter((v) => !isBlankItem(v))
    .map((v) => ({ id: v.id || createId(), title: v.title ?? '', details: v.details ?? '', amount: toNumber(v.amount) }));
}
