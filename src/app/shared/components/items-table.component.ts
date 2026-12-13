import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IconComponent } from './icon.component';
import { DecimalInputDirective } from '../directives/decimal-input.directive';
import { AutoGrowDirective } from '../directives/auto-grow.directive';
import { ItemsArray, createItemGroup } from '../utilities/item-form';
import { UiService } from '../../core/services/ui.service';

/**
 * Reusable service-lines editor: service name, details (one bullet per line) and amount.
 * Used for the main items and for the separately billed section (hosting, domain…).
 */
@Component({
  selector: 'app-items-table',
  imports: [ReactiveFormsModule, IconComponent, DecimalInputDirective, AutoGrowDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="hidden gap-3 rounded-lg bg-navy px-3 py-2.5 text-sm font-semibold text-white md:grid md:grid-cols-[2.25rem_minmax(0,1fr)_9rem_2.5rem]">
      <span class="text-center">#</span>
      <span>الخدمة / البند</span>
      <span>المبلغ ({{ currency() }})</span>
      <span></span>
    </div>

    <div class="divide-y divide-slate-100">
      @for (row of items().controls; track row.controls.id.value; let i = $index) {
        <div class="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 py-3 md:grid-cols-[2.25rem_minmax(0,1fr)_9rem_2.5rem] md:items-start md:px-3" [formGroup]="row">
          <span class="flex items-center text-sm font-semibold text-slate-400 md:h-11 md:justify-center">
            <span class="md:hidden">بند&nbsp;</span>{{ (i + 1).toString().padStart(2, '0') }}
          </span>
          <div class="flex justify-end md:hidden">
            <button type="button" class="btn-icon text-slate-400 hover:text-red-700" (click)="remove(i)" [attr.aria-label]="'حذف البند ' + (i + 1)">
              <app-icon name="trash" [size]="18" />
            </button>
          </div>

          <div class="col-span-2 space-y-2 md:col-span-1">
            <label class="field-label md:sr-only" [for]="idPrefix() + 'title-' + i">اسم الخدمة</label>
            <input
              class="input font-semibold"
              [id]="idPrefix() + 'title-' + i"
              formControlName="title"
              dir="auto"
              [placeholder]="titlePlaceholder()"
              [class.input-error]="showErrors() && !row.controls.title.value.trim()"
            />
            <label class="sr-only" [for]="idPrefix() + 'details-' + i">التفاصيل</label>
            <textarea
              appAutoGrow
              class="input min-h-11 resize-none text-sm leading-6 text-slate-700"
              [id]="idPrefix() + 'details-' + i"
              formControlName="details"
              dir="auto"
              placeholder="التفاصيل (اختياري) — كل سطر يظهر كنقطة في الفاتورة"
            ></textarea>
          </div>

          <div class="col-span-2 md:col-span-1">
            <label class="field-label md:sr-only" [for]="idPrefix() + 'amount-' + i">المبلغ ({{ currency() }})</label>
            <input appDecimalInput class="input text-left font-semibold" [id]="idPrefix() + 'amount-' + i" formControlName="amount" placeholder="0" />
          </div>

          <div class="hidden md:flex md:h-11 md:items-center md:justify-center">
            <button type="button" class="btn-icon text-slate-400 hover:text-red-700" (click)="remove(i)" [attr.aria-label]="'حذف البند ' + (i + 1)">
              <app-icon name="trash" [size]="18" />
            </button>
          </div>
        </div>
      }
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
      <button type="button" class="btn btn-secondary" (click)="add()">
        <app-icon name="plus" [size]="18" /> إضافة بند
      </button>
      <span class="text-sm text-slate-500">الأرقام بالعربي أو الإنجليزي، والكسور مسموحة.</span>
    </div>
  `,
})
export class ItemsTableComponent {
  private readonly ui = inject(UiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly items = input.required<ItemsArray>();
  readonly currency = input('EGP');
  /** Prefix for element ids when two tables are on the same page. */
  readonly idPrefix = input('');
  readonly titlePlaceholder = input('مثال: Corporate Website Design & Development');
  /** Kept for template compatibility; totals are shown by the editor. */
  readonly rowTotals = input<number[]>([]);
  readonly showErrors = input(false);

  add(): void {
    this.items().push(createItemGroup());
    this.items().markAsDirty();
    const index = this.items().length - 1;
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>(`#${this.idPrefix()}title-${index}`)?.focus());
  }

  remove(index: number): void {
    const arr = this.items();
    const removed = arr.at(index);
    if (arr.length === 1) arr.setControl(0, createItemGroup());
    else arr.removeAt(index);
    arr.markAsDirty();
    const v = removed.value;
    if (v.title || v.details || v.amount) {
      this.ui.toast(`تم حذف البند ${index + 1}`, 'info', {
        label: 'تراجع',
        run: () => {
          if (arr.length === 1 && !arr.at(0).value.title && index === 0) arr.setControl(0, removed);
          else arr.insert(Math.min(index, arr.length), removed);
        },
      });
    }
  }
}
