import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IconComponent } from './icon.component';
import { DecimalInputDirective } from '../directives/decimal-input.directive';
import { AutoGrowDirective } from '../directives/auto-grow.directive';
import { EgpPipe } from '../pipes/format.pipes';
import { ItemGroup, ItemsArray, createItemGroup, itemAmount } from '../utilities/item-form';
import { SERVICE_ICONS, guessServiceIcon } from '../utilities/pdf-icons';
import { CatalogService } from '../../core/models/document.models';
import { UiService } from '../../core/services/ui.service';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * Service lines editor: pick a ready-made service from the dropdown (or type one),
 * then quantity × unit price. Used for the main items and the separately billed section.
 */
@Component({
  selector: 'app-items-table',
  imports: [ReactiveFormsModule, IconComponent, DecimalInputDirective, AutoGrowDirective, EgpPipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="divide-y divide-slate-100 rounded-xl border border-slate-200">
      @for (row of items().controls; track row.controls.id.value; let i = $index) {
        <div class="grid grid-cols-[2.25rem_minmax(0,1fr)_2.5rem] gap-x-3 gap-y-2 px-3 py-4" [formGroup]="row">
          <div class="flex h-11 items-center justify-center rounded-lg bg-navy text-sm font-bold text-white">
            {{ (i + 1).toString().padStart(2, '0') }}
          </div>

          <div class="min-w-0 space-y-2">
            <div class="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem]">
              @if (catalog().length) {
                <div>
                  <label class="sr-only" [for]="idPrefix() + 'pick-' + i">{{ 'اختر خدمة جاهزة' | t }}</label>
                  <select
                    class="input border-royal/40 bg-royal/5 font-semibold text-navy"
                    [id]="idPrefix() + 'pick-' + i"
                    (change)="pick(row, $any($event.target))"
                  >
                    <option value="">{{ '⬇ اختر خدمة من القائمة…' | t }}</option>
                    @for (s of catalog(); track s.id) {
                      <option [value]="s.id">{{ lang() === 'ar' ? s.titleAr || s.title : s.title }}{{ s.unitPrice ? ' — ' + (s.unitPrice | egp) : '' }}</option>
                    }
                  </select>
                </div>
              }
              <div [class.sm:col-span-2]="!catalog().length">
                <label class="sr-only" [for]="idPrefix() + 'icon-' + i">{{ 'الأيقونة في الفاتورة' | t }}</label>
                <select class="input text-sm" [id]="idPrefix() + 'icon-' + i" formControlName="icon" [attr.title]="'الأيقونة في الفاتورة' | t">
                  <option value="">{{ 'أيقونة تلقائية' | t }}</option>
                  @for (ic of icons; track ic.key) {
                    <option [value]="ic.key">{{ ic.label | t }}</option>
                  }
                </select>
              </div>
            </div>
            <label class="sr-only" [for]="idPrefix() + 'title-' + i">{{ 'اسم الخدمة' | t }}</label>
            <input
              class="input font-semibold"
              [id]="idPrefix() + 'title-' + i"
              formControlName="title"
              dir="auto"
              [placeholder]="titlePlaceholder() | t"
              [class.input-error]="showErrors() && !row.controls.title.value.trim()"
            />
            <label class="sr-only" [for]="idPrefix() + 'details-' + i">{{ 'الوصف' | t }}</label>
            <textarea
              appAutoGrow
              class="input min-h-11 resize-none text-sm leading-6 text-slate-700"
              [id]="idPrefix() + 'details-' + i"
              formControlName="details"
              dir="auto"
              [placeholder]="'وصف مختصر تحت اسم الخدمة (اختياري)' | t"
            ></textarea>
            <div class="grid grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)] gap-2">
              <div>
                <label class="field-label" [for]="idPrefix() + 'qty-' + i">{{ 'الكمية' | t }}</label>
                <input appDecimalInput class="input px-2 text-center font-semibold" [id]="idPrefix() + 'qty-' + i" formControlName="quantity" placeholder="1" />
              </div>
              <div>
                <label class="field-label" [for]="idPrefix() + 'price-' + i">{{ 'سعر الوحدة ({c})' | t: { c: currency() } }}</label>
                <input appDecimalInput class="input text-left font-semibold" [id]="idPrefix() + 'price-' + i" formControlName="unitPrice" placeholder="0" />
              </div>
              <div>
                <span class="field-label">{{ 'الإجمالي' | t }}</span>
                <div class="flex h-11 items-center justify-end rounded-xl bg-mist px-3 font-bold text-navy tabular-nums" dir="ltr">
                  {{ total(row) | egp: false }}
                </div>
              </div>
            </div>
          </div>

          <div class="flex justify-center">
            <button type="button" class="btn-icon text-slate-400 hover:text-red-700" (click)="remove(i)" [attr.aria-label]="'حذف البند {n}' | t: { n: i + 1 }">
              <app-icon name="trash" [size]="18" />
            </button>
          </div>
        </div>
      }
    </div>

    <div class="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" class="btn btn-secondary" (click)="add()">
        <app-icon name="plus" [size]="18" /> {{ 'إضافة بند' | t }}
      </button>
      <span class="text-sm text-slate-500">{{ 'اختار من القائمة أو اكتب خدمة جديدة. الأرقام بالعربي أو الإنجليزي.' | t }}</span>
    </div>
  `,
})
export class ItemsTableComponent {
  private readonly ui = inject(UiService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly items = input.required<ItemsArray>();
  /** Ready-made services for the dropdown (empty = no dropdown). */
  readonly catalog = input<CatalogService[]>([]);
  readonly currency = input('EGP');
  /** Language of the document: picks the Arabic or English name from the catalog. */
  readonly lang = input<'ar' | 'en'>('en');
  /** Prefix for element ids when two tables are on the same page. */
  readonly idPrefix = input('');
  readonly titlePlaceholder = input('أو اكتب اسم الخدمة');
  /** Kept for template compatibility; the editor reads its own totals. */
  readonly rowTotals = input<number[]>([]);
  readonly showErrors = input(false);

  protected readonly icons = SERVICE_ICONS;

  protected total(row: ItemGroup): number {
    return itemAmount(row.getRawValue());
  }

  /** Fills the line from a catalog service; the user can still edit everything. */
  protected pick(row: ItemGroup, select: HTMLSelectElement): void {
    const service = this.catalog().find((s) => s.id === select.value);
    select.value = '';
    if (!service) return;
    row.patchValue({
      title: this.lang() === 'ar' ? service.titleAr || service.title : service.title,
      details: this.lang() === 'ar' ? service.descriptionAr || service.description : service.description,
      icon: service.icon || guessServiceIcon(service.title),
      quantity: row.controls.quantity.value || '1',
      unitPrice: service.unitPrice ? String(service.unitPrice) : row.controls.unitPrice.value,
    });
    row.markAsDirty();
    const index = this.items().controls.indexOf(row);
    setTimeout(() => {
      const target = service.unitPrice ? `#${this.idPrefix()}qty-${index}` : `#${this.idPrefix()}price-${index}`;
      this.host.nativeElement.querySelector<HTMLInputElement>(target)?.focus();
    });
  }

  add(): void {
    this.items().push(createItemGroup());
    this.items().markAsDirty();
    const index = this.items().length - 1;
    const first = this.catalog().length ? 'pick' : 'title';
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(`#${this.idPrefix()}${first}-${index}`)?.focus());
  }

  remove(index: number): void {
    const arr = this.items();
    const removed = arr.at(index);
    if (arr.length === 1) arr.setControl(0, createItemGroup());
    else arr.removeAt(index);
    arr.markAsDirty();
    const v = removed.value;
    if (v.title || v.details || v.unitPrice) {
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
