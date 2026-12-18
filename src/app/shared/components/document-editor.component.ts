import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AppDocument, DocLang, DocumentType, ExtraCurrency, LineItem } from '../../core/models/document.models';
import { DOCUMENT_TYPES, isDocumentType } from '../../core/models/document-types';
import { CompanySettingsService } from '../../core/services/company-settings.service';
import { DocumentNumberingService } from '../../core/services/document-numbering.service';
import { DocumentService, DuplicateNumberError } from '../../core/services/document.service';
import { DocumentActionsService, ExportFormat } from '../../core/services/document-actions.service';
import { UiService, errorMessage } from '../../core/services/ui.service';
import { createId } from '../utilities/id.utils';
import { addDays, isValidIsoDate, todayIso } from '../utilities/date.utils';
import { roundMoney, sumMoney, toNumber } from '../utilities/number.utils';
import { ItemGroup, ItemValue, createItemGroup, isBlankItem, itemAmount, toLineItems } from '../utilities/item-form';
import { ItemsTableComponent } from './items-table.component';
import { CopyActionsComponent } from './copy-actions.component';
import { IconComponent } from './icon.component';
import { ArDatePipe, EgpPipe } from '../pipes/format.pipes';
import { DecimalInputDirective } from '../directives/decimal-input.directive';
import { TPipe } from '../../core/i18n/t.pipe';

export interface CanLeave {
  canLeave(): Promise<boolean>;
}

const DEFAULT_EXTRAS_TITLE = 'HOSTING & DOMAIN (ANNUAL)';
const DEFAULT_EXTRAS_TITLE_AR = 'الاستضافة والدومين (سنوي)';
const DOC_LANG_KEY = 'bzx-doc-lang';

/** New documents start in the language used last time (English the first time, like the original design). */
function lastDocLang(): DocLang {
  try {
    return localStorage.getItem(DOC_LANG_KEY) === 'ar' ? 'ar' : 'en';
  } catch {
    return 'en';
  }
}

/**
 * One editor for quotations and invoices. The type comes from route data,
 * the optional `id` from the route parameter (component input binding).
 */
@Component({
  selector: 'app-document-editor',
  imports: [ReactiveFormsModule, RouterLink, ItemsTableComponent, CopyActionsComponent, IconComponent, EgpPipe, ArDatePipe, DecimalInputDirective, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:beforeunload)': 'onBeforeUnload($event)' },
  template: `
    @if (notFound()) {
      <div class="card mx-auto max-w-lg text-center">
        <h1 class="text-xl font-bold text-navy">{{ 'المستند غير موجود' | t }}</h1>
        <p class="mt-2 text-slate-600">{{ 'ربما تم حذفه. يمكنك الرجوع إلى سجل المستندات.' | t }}</p>
        <a routerLink="/history" class="btn btn-primary mt-5">{{ 'سجل المستندات' | t }}</a>
      </div>
    } @else if (loading()) {
      <div class="card animate-pulse text-slate-400">{{ 'جاري التحميل…' | t }}</div>
    } @else {
      <form [formGroup]="form" (ngSubmit)="saveAndDownload()" class="pb-28 lg:pb-0" novalidate>
        <header class="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p class="text-sm font-semibold text-royal">{{ meta().pluralAr | t }}</p>
            <h1 class="page-title">
              {{ docId() ? ('تعديل {x}' | t: { x: meta().labelAr | t }) : (meta().newLabelAr | t) }}
              @if (docId()) {
                <span class="ms-2 align-middle text-base font-semibold text-slate-400" dir="ltr">{{ form.controls.number.value }}</span>
              }
            </h1>
          </div>
          @if (docId()) {
            <button type="button" class="btn btn-ghost" (click)="startNew()">
              <app-icon name="plus" [size]="18" /> {{ meta().newLabelAr | t }}
            </button>
          }
        </header>

        @if (copiedFrom(); as src) {
          <div class="mb-5 flex items-start gap-3 rounded-xl border border-royal/25 bg-royal/5 px-4 py-3 text-sm leading-6 text-navy">
            <app-icon name="check" [size]="18" class="mt-0.5 text-royal" />
            <span>
              {{ 'تم نسخ البيانات من {src}. عدّل ما تريد ثم احفظ لإنشاء {x} جديد برقم {n} — المستند الأصلي لن يتغير.' | t: { src: src, x: meta().labelAr | t, n: form.controls.number.value } }}
            </span>
          </div>
        }

        <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div class="min-w-0 space-y-5">
            <section class="card">
              <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 class="card-title mb-0">{{ 'بيانات المستند' | t }}</h2>
                <div class="flex items-center gap-2 text-sm">
                  <span class="font-semibold text-slate-600" id="docLangLabel">{{ 'لغة الفاتورة' | t }}</span>
                  <div class="inline-flex rounded-xl border border-slate-200 bg-mist p-1" role="radiogroup" aria-labelledby="docLangLabel">
                    <button type="button" id="docLangAr" role="radio" class="rounded-lg px-3 py-1 font-semibold transition"
                      [class]="form.controls.lang.value === 'ar' ? 'bg-navy text-white' : 'text-slate-600'"
                      [attr.aria-checked]="form.controls.lang.value === 'ar'" (click)="setLang('ar')">{{ 'عربي' | t }}</button>
                    <button type="button" id="docLangEn" role="radio" class="rounded-lg px-3 py-1 font-semibold transition"
                      [class]="form.controls.lang.value === 'en' ? 'bg-navy text-white' : 'text-slate-600'"
                      [attr.aria-checked]="form.controls.lang.value === 'en'" (click)="setLang('en')">English</button>
                  </div>
                </div>
              </div>
              <div class="grid gap-4 sm:grid-cols-3">
                <div>
                  <label class="field-label" for="number">{{ 'رقم {x}' | t: { x: meta().labelAr | t } }} <span class="text-red-600">*</span></label>
                  <input id="number" class="input text-left font-semibold" dir="ltr" formControlName="number" [class.input-error]="invalid('number') || numberError()" />
                  @if (numberError()) {
                    <p class="field-error">{{ numberError() }}</p>
                  } @else if (invalid('number')) {
                    <p class="field-error">{{ 'رقم المستند مطلوب' | t }}</p>
                  } @else {
                    <p class="field-hint">{{ 'يُنشأ تلقائياً ويمكنك تعديله.' | t }}</p>
                  }
                </div>
                <div>
                  <label class="field-label" for="date">{{ 'تاريخ الإصدار' | t }} <span class="text-red-600">*</span></label>
                  <input id="date" type="date" class="input" formControlName="date" [class.input-error]="invalid('date')" />
                  @if (invalid('date')) {
                    <p class="field-error">{{ 'اختر تاريخاً صحيحاً' | t }}</p>
                  }
                </div>
                <div>
                  <label class="field-label" for="dueDate">{{ (type() === 'quotation' ? 'العرض ساري حتى' : 'تاريخ الاستحقاق (Due Date)') | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                  <input id="dueDate" type="date" class="input" formControlName="dueDate" />
                </div>
              </div>
            </section>

            <section class="card">
              <h2 class="card-title">{{ 'العميل (Bill To)' | t }}</h2>
              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <label class="field-label" for="customerName">{{ 'اسم العميل / الشركة' | t }} <span class="text-red-600">*</span></label>
                  <input id="customerName" class="input" dir="auto" formControlName="customerName" [class.input-error]="invalid('customerName')" />
                  @if (invalid('customerName')) {
                    <p class="field-error">{{ 'اسم العميل مطلوب' | t }}</p>
                  }
                </div>
                <div>
                  <label class="field-label" for="customerAttn">{{ 'الشخص المسؤول (Attn)' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                  <input id="customerAttn" class="input" dir="auto" formControlName="customerAttn" />
                </div>
                <div>
                  <label class="field-label" for="customerPhone">{{ 'رقم الهاتف' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                  <input id="customerPhone" class="input text-left" dir="ltr" inputmode="tel" formControlName="customerPhone" />
                </div>
                <div>
                  <label class="field-label" for="customerEmail">{{ 'الإيميل' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                  <input id="customerEmail" class="input text-left" dir="ltr" type="email" formControlName="customerEmail" />
                </div>
                <div>
                  <label class="field-label" for="customerAddress">{{ 'العنوان' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                  <input id="customerAddress" class="input" dir="auto" formControlName="customerAddress" />
                </div>
                <div>
                  <label class="field-label" for="projectName">{{ 'اسم المشروع' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                  <input id="projectName" class="input" dir="auto" formControlName="projectName" />
                </div>
              </div>
            </section>

            <section class="card">
              <div class="mb-4 flex items-baseline justify-between gap-3">
                <h2 class="card-title mb-0">{{ 'الخدمات والبنود' | t }}</h2>
                @if (itemsError()) {
                  <p class="field-error mt-0">{{ itemsError() }}</p>
                }
              </div>
              <app-items-table [items]="form.controls.items" [catalog]="catalog()" [lang]="form.controls.lang.value" [showErrors]="submitted()" />
              <div class="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-3">
                <div>
                  <label class="field-label" for="discount">{{ 'خصم (ج.م)' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                  <input id="discount" appDecimalInput class="input text-left" formControlName="discount" placeholder="0" />
                </div>
                <div class="flex items-end pb-3">
                  <label class="check"><input type="checkbox" formControlName="taxEnabled" /> {{ 'إضافة ضريبة' | t }}</label>
                </div>
                @if (form.controls.taxEnabled.value) {
                  <div>
                    <label class="field-label" for="taxRate">{{ 'نسبة الضريبة %' | t }}</label>
                    <input id="taxRate" appDecimalInput class="input text-left" formControlName="taxRate" placeholder="14" />
                  </div>
                }
              </div>
            </section>

            <section class="card">
              <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 class="card-title mb-1">{{ 'بنود تُحاسب منفصلة' | t }}</h2>
                  <p class="text-sm text-slate-500">{{ 'مثل الاستضافة والدومين بالدولار. تظهر في جدول لوحدها ولا تُضاف على الإجمالي.' | t }}</p>
                </div>
                <label class="check">
                  <input type="checkbox" [checked]="extrasOn()" (change)="toggleExtras($any($event.target).checked)" />
                  {{ 'إضافة القسم' | t }}
                </label>
              </div>
              @if (extrasOn()) {
                <div class="mt-4 grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
                  <div>
                    <label class="field-label" for="extrasTitle">{{ 'عنوان القسم (يظهر في الفاتورة)' | t }}</label>
                    <input id="extrasTitle" class="input" dir="auto" formControlName="extrasTitle" />
                  </div>
                  <div>
                    <label class="field-label" for="extrasCurrency">{{ 'العملة' | t }}</label>
                    <select id="extrasCurrency" class="input" formControlName="extrasCurrency">
                      <option value="USD">{{ 'دولار (USD)' | t }}</option>
                      <option value="EGP">{{ 'جنيه (EGP)' | t }}</option>
                    </select>
                  </div>
                </div>
                <div class="mt-4">
                  <app-items-table
                    [items]="form.controls.extrasItems"
                    [catalog]="catalog()"
                    idPrefix="x-"
                    [lang]="form.controls.lang.value"
                    [currency]="form.controls.extrasCurrency.value"
                  />
                </div>
                <div class="mt-4">
                  <label class="field-label" for="extrasNote">{{ 'ملاحظة تحت الجدول' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                  <input id="extrasNote" class="input" dir="auto" formControlName="extrasNote" />
                </div>
              }
            </section>

            <section class="card">
              <h2 class="card-title">{{ (type() === 'quotation' ? 'ملاحظات وشروط' : 'ملاحظات') | t }}</h2>
              <div class="grid gap-4">
                <div>
                  <label class="field-label" for="notes">{{ 'ملاحظات' | t }} <span class="field-optional">{{ '(كل سطر يظهر كنقطة في الفاتورة)' | t }}</span></label>
                  <textarea id="notes" rows="3" class="input leading-7" dir="auto" formControlName="notes"></textarea>
                </div>
                @if (type() === 'quotation') {
                  <div>
                    <label class="field-label" for="terms">{{ 'الشروط والأحكام' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
                    <textarea id="terms" rows="4" class="input leading-7" dir="auto" formControlName="terms"></textarea>
                  </div>
                }
              </div>
            </section>
          </div>

          <aside class="lg:sticky lg:top-6 lg:self-start">
            <div class="card">
              <dl class="space-y-2 text-sm">
                <div class="flex justify-between"><dt class="text-slate-500">Subtotal</dt><dd class="font-semibold text-navy tabular-nums" dir="ltr">{{ subtotal() | egp }}</dd></div>
                @if (discount()) {
                  <div class="flex justify-between"><dt class="text-slate-500">{{ 'خصم' | t }}</dt><dd class="font-semibold text-red-700 tabular-nums" dir="ltr">−{{ discount() | egp }}</dd></div>
                }
                @if (taxAmount()) {
                  <div class="flex justify-between"><dt class="text-slate-500">{{ 'ضريبة' | t }} {{ taxRateValue() }}%</dt><dd class="font-semibold text-navy tabular-nums" dir="ltr">{{ taxAmount() | egp }}</dd></div>
                }
              </dl>
              <p class="mt-4 text-sm text-slate-500">{{ 'الإجمالي' | t }}</p>
              <p class="mt-1 text-3xl font-bold text-navy tabular-nums" dir="ltr">{{ grandTotal() | egp: false }}</p>
              <p class="text-sm font-semibold text-slate-500">{{ 'جنيه مصري (EGP)' | t }}</p>
              <dl class="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
                <div class="flex justify-between"><dt class="text-slate-500">{{ 'عدد البنود' | t }}</dt><dd class="font-semibold text-navy">{{ filledCount() }}</dd></div>
                @if (extrasOn() && extrasTotal()) {
                  <div class="flex justify-between"><dt class="text-slate-500">{{ 'منفصل' | t }}</dt><dd class="font-semibold text-navy" dir="ltr">{{ extrasTotal() }} {{ form.controls.extrasCurrency.value }}</dd></div>
                }
                @if (lastSaved()) {
                  <div class="flex justify-between"><dt class="text-slate-500">{{ 'آخر حفظ' | t }}</dt><dd class="font-semibold text-navy">{{ lastSaved() | arDate }}</dd></div>
                }
              </dl>
              <div class="mt-5 grid gap-2">
                <button type="submit" class="btn btn-primary w-full" [disabled]="busy()">
                  <app-icon name="download" [size]="18" /> {{ 'حفظ وتحميل PDF' | t }}
                </button>
                <button type="button" id="savePng" class="btn btn-secondary w-full" [disabled]="busy()" (click)="saveAndDownload('png')">
                  <app-icon name="image" [size]="18" /> {{ 'حفظ وتحميل PNG' | t }}
                </button>
                <button type="button" class="btn btn-secondary w-full" [disabled]="busy()" (click)="saveAndPreview()">
                  <app-icon name="eye" [size]="18" /> {{ 'حفظ ومعاينة' | t }}
                </button>
                <button type="button" class="btn btn-ghost w-full" [disabled]="busy()" (click)="saveOnly()">
                  <app-icon name="save" [size]="18" /> {{ 'حفظ فقط' | t }}
                </button>
              </div>
              @if (busy()) {
                <p class="mt-3 text-center text-sm text-slate-500">{{ 'جاري التنفيذ…' | t }}</p>
              }
            </div>
            @if (docId()) {
              <div class="card mt-4">
                <app-copy-actions [sourceType]="type()" [sourceId]="docId()!" [compact]="true" />
              </div>
              <p class="mt-3 flex gap-2 px-1 text-xs leading-5 text-slate-500">
                <app-icon name="shield" [size]="16" />
                {{ 'بيانات الشركة في هذا المستند محفوظة كما كانت وقت إنشائه، ولا تتغير بتعديل إعدادات الشركة.' | t }}
              </p>
            }
          </aside>
        </div>

        <div class="fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
          <div class="min-w-0 flex-1">
            <p class="text-xs text-slate-500">{{ 'الإجمالي' | t }}</p>
            <p class="truncate text-lg font-bold text-navy tabular-nums" dir="ltr">{{ grandTotal() | egp }}</p>
          </div>
          <button type="button" class="btn btn-secondary px-3" [disabled]="busy()" (click)="saveAndPreview()" [attr.aria-label]="'حفظ ومعاينة' | t">
            <app-icon name="eye" [size]="18" />
          </button>
          <button type="button" class="btn btn-secondary px-3" [disabled]="busy()" (click)="saveAndDownload('png')" [attr.aria-label]="'حفظ وتحميل PNG' | t">
            PNG
          </button>
          <button type="submit" class="btn btn-primary" [disabled]="busy()">
            <app-icon name="download" [size]="18" /> PDF
          </button>
        </div>
      </form>
    }
  `,
})
export class DocumentEditorComponent implements OnInit, CanLeave {
  private readonly documents = inject(DocumentService);
  private readonly numbering = inject(DocumentNumberingService);
  private readonly settings = inject(CompanySettingsService);
  private readonly actions = inject(DocumentActionsService);
  private readonly ui = inject(UiService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** From route data. */
  readonly type = input.required<DocumentType>();
  /** From the `:id` route parameter (undefined for new documents). */
  readonly id = input<string>();
  /** Query param `?from=<type>:<id>` — pre-fill a new document from a saved one. */
  readonly from = input<string>();

  protected readonly meta = computed(() => DOCUMENT_TYPES[this.type()]);

  protected readonly docId = signal<string | null>(null);
  protected readonly loading = signal(true);
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  protected readonly numberError = signal<string | null>(null);
  protected readonly itemsError = signal<string | null>(null);
  protected readonly lastSaved = signal<string | null>(null);
  protected readonly copiedFrom = signal<string | null>(null);
  protected readonly extrasOn = signal(false);
  protected readonly busy = computed(() => this.saving() || this.actions.busy());

  private existing: AppDocument | null = null;

  /** Switches the printed language; default texts that were not edited follow the language. */
  protected setLang(lang: DocLang): void {
    const c = this.form.controls;
    if (c.lang.value === lang) return;
    const s = this.settings.settings();
    const swap = (ctrl: FormControl<string>, en: string | undefined, ar: string | undefined) => {
      const from = lang === 'ar' ? en : ar;
      const to = lang === 'ar' ? ar : en;
      if (to !== undefined && ctrl.value.trim() === (from ?? '').trim()) ctrl.setValue(to);
    };
    swap(c.notes, s?.defaultNotes, s?.defaultNotesAr);
    swap(c.extrasTitle, DEFAULT_EXTRAS_TITLE, DEFAULT_EXTRAS_TITLE_AR);
    // Lines picked from the catalog switch to the other language's name.
    for (const row of [...c.items.controls, ...c.extrasItems.controls]) {
      const v = row.getRawValue();
      const svc = this.catalog().find((x) => (lang === 'ar' ? x.title : x.titleAr) === v.title);
      if (!svc) continue;
      const fromDesc = lang === 'ar' ? svc.description : svc.descriptionAr;
      row.patchValue({
        title: (lang === 'ar' ? svc.titleAr : svc.title) || v.title,
        details: v.details === fromDesc ? (lang === 'ar' ? svc.descriptionAr : svc.description) || v.details : v.details,
      });
    }
    c.lang.setValue(lang);
    this.form.markAsDirty();
    try {
      localStorage.setItem(DOC_LANG_KEY, lang);
    } catch {
      /* private mode */
    }
  }

  readonly form = new FormGroup({
    lang: new FormControl<DocLang>('en', { nonNullable: true }),
    number: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    date: new FormControl(todayIso(), { nonNullable: true, validators: [Validators.required] }),
    customerName: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    customerAttn: new FormControl('', { nonNullable: true }),
    customerPhone: new FormControl('', { nonNullable: true }),
    customerEmail: new FormControl('', { nonNullable: true }),
    customerAddress: new FormControl('', { nonNullable: true }),
    projectName: new FormControl('', { nonNullable: true }),
    dueDate: new FormControl('', { nonNullable: true }),
    discount: new FormControl('', { nonNullable: true }),
    taxEnabled: new FormControl(false, { nonNullable: true }),
    taxRate: new FormControl('14', { nonNullable: true }),
    notes: new FormControl('', { nonNullable: true }),
    terms: new FormControl('', { nonNullable: true }),
    validity: new FormControl('', { nonNullable: true }),
    items: new FormArray<ItemGroup>([createItemGroup()]),
    extrasTitle: new FormControl(DEFAULT_EXTRAS_TITLE, { nonNullable: true }),
    extrasCurrency: new FormControl<ExtraCurrency>('USD', { nonNullable: true }),
    extrasNote: new FormControl('', { nonNullable: true }),
    extrasItems: new FormArray<ItemGroup>([createItemGroup()]),
  });

  private readonly values = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  protected readonly subtotal = computed(() => sumMoney(((this.values().items ?? []) as ItemValue[]).map(itemAmount)));
  protected readonly discount = computed(() => Math.min(this.subtotal(), roundMoney(toNumber(this.values().discount))));
  protected readonly taxRateValue = computed(() => (this.values().taxEnabled ? toNumber(this.values().taxRate) : 0));
  protected readonly taxAmount = computed(() => roundMoney(((this.subtotal() - this.discount()) * this.taxRateValue()) / 100));
  protected readonly grandTotal = computed(() => roundMoney(this.subtotal() - this.discount() + this.taxAmount()));
  protected readonly catalog = computed(() => this.settings.settings()?.servicesCatalog ?? []);
  protected readonly filledCount = computed(() => ((this.values().items ?? []) as ItemValue[]).filter((v) => !isBlankItem(v)).length);
  protected readonly extrasTotal = computed(() => sumMoney(((this.values().extrasItems ?? []) as ItemValue[]).map(itemAmount)));

  constructor() {
    this.form.controls.number.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.numberError.set(null));
    this.form.controls.items.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.itemsError.set(null));
    // Keep the suggested number in the document's year while it has not been edited by hand.
    this.form.controls.date.valueChanges.pipe(takeUntilDestroyed()).subscribe(async (date) => {
      const dueCtrl = this.form.controls.dueDate;
      if (!this.docId() && dueCtrl.pristine && isValidIsoDate(date)) {
        const days = this.type() === 'quotation' ? 14 : (this.settings.settings()?.defaultDueDays ?? 7);
        dueCtrl.setValue(addDays(date, days), { emitEvent: false });
      }
      const year = Number(date?.slice(0, 4));
      if (!this.docId() && this.form.controls.number.pristine && year > 1999) {
        const next = await this.numbering.next(this.type(), year);
        if (this.form.controls.number.pristine) this.form.controls.number.setValue(next, { emitEvent: false });
      }
    });
  }

  async ngOnInit(): Promise<void> {
    try {
      const id = this.id();
      if (id) await this.loadExisting(id);
      else await this.initNew();
    } catch (err) {
      this.ui.error(errorMessage(err, 'تعذر تحميل البيانات المحلية.'));
    } finally {
      this.loading.set(false);
    }
  }

  private async loadExisting(id: string): Promise<void> {
    const doc = await this.documents.get(this.type(), id);
    if (!doc) {
      this.notFound.set(true);
      return;
    }
    this.existing = doc;
    this.docId.set(doc.id);
    this.lastSaved.set(doc.updatedAt);
    this.patch(doc);
  }

  private async initNew(): Promise<void> {
    this.existing = null;
    this.docId.set(null);
    this.lastSaved.set(null);
    this.submitted.set(false);
    this.numberError.set(null);
    this.itemsError.set(null);
    const s = this.settings.settings();
    const date = todayIso();
    const number = await this.numbering.next(this.type(), Number(date.slice(0, 4)));
    const quotation = this.type() === 'quotation';
    const lang = lastDocLang();
    this.form.reset({
      lang,
      number,
      date,
      customerName: '',
      customerAttn: '',
      customerPhone: '',
      customerEmail: '',
      customerAddress: '',
      projectName: '',
      dueDate: addDays(date, quotation ? 14 : (s?.defaultDueDays ?? 7)),
      discount: '',
      taxEnabled: s?.defaultTaxEnabled ?? false,
      taxRate: String(s?.defaultTaxRate ?? 14),
      notes: (lang === 'ar' ? s?.defaultNotesAr : s?.defaultNotes) ?? '',
      terms: quotation ? (s?.defaultQuotationTerms ?? '') : '',
      validity: quotation ? (s?.defaultQuotationValidity ?? '') : '',
      extrasTitle: lang === 'ar' ? DEFAULT_EXTRAS_TITLE_AR : DEFAULT_EXTRAS_TITLE,
      extrasCurrency: 'USD',
      extrasNote: '',
    });
    this.setItems(this.form.controls.items, [createItemGroup()]);
    this.setItems(this.form.controls.extrasItems, [createItemGroup()]);
    this.extrasOn.set(false);
    await this.applySource();
    this.form.markAsPristine();
  }

  /** Copies customer, items, extras and notes from `?from=type:id` into the new document. */
  private async applySource(): Promise<void> {
    this.copiedFrom.set(null);
    const [srcType, srcId] = (this.from() ?? '').split(':');
    if (!isDocumentType(srcType) || !srcId) return;
    const src = await this.documents.get(srcType, srcId);
    if (!src) {
      this.ui.error('المستند المطلوب النسخ منه غير موجود.');
      return;
    }
    const v = this.form.getRawValue();
    const keepTerms = this.type() === 'quotation' && src.type === 'quotation';
    this.patch({
      ...src,
      number: v.number,
      date: v.date,
      dueDate: v.dueDate,
      notes: src.notes || v.notes,
      terms: keepTerms ? src.terms || v.terms : v.terms,
      validity: keepTerms ? src.validity || v.validity : v.validity,
      items: src.items.map((i) => ({ ...i, id: createId() })),
      extras: src.extras ? { ...src.extras, items: src.extras.items.map((i) => ({ ...i, id: createId() })) } : null,
    });
    this.copiedFrom.set(src.number);
  }

  private patch(doc: AppDocument): void {
    this.form.reset({
      lang: doc.lang ?? 'en',
      number: doc.number,
      date: doc.date,
      customerName: doc.customer.name,
      customerAttn: doc.customer.attn ?? '',
      customerPhone: doc.customer.phone,
      customerEmail: doc.customer.email ?? '',
      customerAddress: doc.customer.address ?? '',
      projectName: doc.project.name,
      dueDate: doc.dueDate ?? '',
      discount: doc.discount ? String(doc.discount) : '',
      taxEnabled: !!doc.taxEnabled,
      taxRate: String(doc.taxRate || this.settings.settings()?.defaultTaxRate || 14),
      notes: doc.notes,
      terms: doc.terms ?? '',
      validity: doc.validity ?? '',
      extrasTitle: doc.extras?.title ?? DEFAULT_EXTRAS_TITLE,
      extrasCurrency: doc.extras?.currency ?? 'USD',
      extrasNote: doc.extras?.note ?? '',
    });
    const groups = (doc.items as LineItem[]).map((i) => createItemGroup(i));
    this.setItems(this.form.controls.items, groups.length ? groups : [createItemGroup()]);
    const extras = (doc.extras?.items ?? []).map((i) => createItemGroup(i));
    this.setItems(this.form.controls.extrasItems, extras.length ? extras : [createItemGroup()]);
    this.extrasOn.set(!!doc.extras);
    this.form.markAsPristine();
  }

  private setItems(arr: FormArray<ItemGroup>, groups: ItemGroup[]): void {
    arr.clear({ emitEvent: false });
    groups.forEach((g) => arr.push(g, { emitEvent: false }));
    arr.updateValueAndValidity();
  }

  protected toggleExtras(on: boolean): void {
    this.extrasOn.set(on);
    this.form.markAsDirty();
    if (on) setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('#x-title-0')?.focus());
  }

  protected invalid(name: 'number' | 'date' | 'customerName'): boolean {
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  /** Validates and converts the form into a document. Returns null (and shows errors) when invalid. */
  private buildDocument(): AppDocument | null {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    const v = this.form.getRawValue();
    const items = toLineItems(v.items);
    let itemsProblem: string | null = null;
    if (!items.length) itemsProblem = 'أضف بنداً واحداً على الأقل';
    else if (items.some((r) => !r.title.trim())) itemsProblem = 'اكتب اسم كل خدمة';
    this.itemsError.set(itemsProblem);
    const dateOk = isValidIsoDate(v.date);
    if (this.form.invalid || itemsProblem || !dateOk) {
      if (!dateOk) this.form.controls.date.setErrors({ date: true });
      this.ui.error('راجع الحقول المطلوبة المُعلَّمة باللون الأحمر.');
      setTimeout(() =>
        this.host.nativeElement.querySelector<HTMLElement>('.input-error, .field-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
      );
      return null;
    }
    const extrasItems = toLineItems(v.extrasItems);
    const now = new Date().toISOString();
    return {
      id: this.existing?.id ?? createId(),
      type: this.type(),
      lang: v.lang,
      number: v.number.trim(),
      date: v.date,
      dueDate: v.dueDate,
      customer: { name: v.customerName, attn: v.customerAttn, phone: v.customerPhone, email: v.customerEmail, address: v.customerAddress },
      project: { name: v.projectName, address: this.existing?.project.address ?? '' },
      items,
      subtotal: 0,
      discount: toNumber(v.discount),
      taxEnabled: v.taxEnabled,
      taxRate: toNumber(v.taxRate),
      taxAmount: 0,
      grandTotal: 0,
      extras:
        this.extrasOn() && extrasItems.length
          ? { title: v.extrasTitle, currency: v.extrasCurrency, items: extrasItems, note: v.extrasNote }
          : null,
      notes: v.notes,
      terms: this.type() === 'quotation' ? v.terms : '',
      validity: this.type() === 'quotation' ? v.validity : '',
      currency: 'EGP',
      companySnapshot: this.existing?.companySnapshot ?? this.settings.snapshot(),
      createdAt: this.existing?.createdAt ?? now,
      updatedAt: now,
    };
  }

  private async persist(silent = false): Promise<AppDocument | null> {
    if (this.busy()) return null;
    const doc = this.buildDocument();
    if (!doc) return null;
    this.saving.set(true);
    try {
      const saved = await this.documents.save(doc);
      const wasNew = !this.existing;
      this.existing = saved;
      this.docId.set(saved.id);
      this.lastSaved.set(saved.updatedAt);
      this.patch(saved);
      this.submitted.set(false);
      if (wasNew) void this.router.navigate([this.meta().route, saved.id], { replaceUrl: true });
      if (!silent) this.ui.success(`تم حفظ ${this.meta().labelAr} ${saved.number}`);
      return saved;
    } catch (err) {
      if (err instanceof DuplicateNumberError) {
        this.numberError.set(err.message);
        this.host.nativeElement.querySelector<HTMLElement>('#number')?.focus();
      }
      this.ui.error(errorMessage(err, 'تعذر حفظ المستند.'));
      return null;
    } finally {
      this.saving.set(false);
    }
  }

  protected async saveOnly(): Promise<void> {
    await this.persist();
  }

  protected async saveAndPreview(): Promise<void> {
    const saved = await this.persist(true);
    if (saved) await this.actions.previewDocument(saved);
  }

  protected async saveAndDownload(format: ExportFormat = 'pdf'): Promise<void> {
    const saved = await this.persist(true);
    if (saved) await this.actions.downloadDocument(saved, format);
  }

  protected startNew(): void {
    void this.router.navigate([this.meta().route, 'new']);
  }

  async canLeave(): Promise<boolean> {
    if (!this.form.dirty) return true;
    return this.ui.confirm({
      title: 'تغييرات غير محفوظة',
      message: 'لديك تعديلات لم يتم حفظها في هذا المستند. هل تريد المغادرة بدون حفظ؟',
      confirmText: 'مغادرة بدون حفظ',
      cancelText: 'البقاء',
      danger: true,
    });
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.form.dirty) event.preventDefault();
  }
}
