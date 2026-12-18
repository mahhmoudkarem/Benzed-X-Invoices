import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AppDocument, DocumentIndexEntry, DocumentType } from '../../core/models/document.models';
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LIST, isDocumentType } from '../../core/models/document-types';
import { DocumentService } from '../../core/services/document.service';
import { DocumentActionsService, ExportFormat } from '../../core/services/document-actions.service';
import { UiService, errorMessage } from '../../core/services/ui.service';
import { IconComponent } from '../../shared/components/icon.component';
import { CopyActionsComponent } from '../../shared/components/copy-actions.component';
import { ArDatePipe, DocTypePipe, EgpPipe } from '../../shared/pipes/format.pipes';
import { normalizeDigits } from '../../shared/utilities/number.utils';
import { TPipe } from '../../core/i18n/t.pipe';

@Component({
  selector: 'app-document-history',
  imports: [RouterLink, IconComponent, CopyActionsComponent, EgpPipe, ArDatePipe, DocTypePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="mb-6">
      <h1 class="page-title">{{ 'سجل المستندات' | t }}</h1>
      <p class="mt-1 text-slate-600">{{ 'كل الفواتير وعروض الأسعار المحفوظة على هذا الجهاز.' | t }}</p>
    </header>

    <section class="card mb-5">
      <div class="grid gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
        <div>
          <label class="field-label" for="q">{{ 'بحث' | t }}</label>
          <div class="relative">
            <span class="pointer-events-none absolute inset-y-0 start-3 flex items-center text-slate-400"><app-icon name="search" [size]="18" /></span>
            <input id="q" class="input ps-10" type="search" [placeholder]="'اسم العميل أو رقم المستند' | t" [value]="query()" (input)="query.set($any($event.target).value)" />
          </div>
        </div>
        <div>
          <label class="field-label" for="type">{{ 'نوع المستند' | t }}</label>
          <select id="type" class="input" [value]="type()" (change)="setType($any($event.target).value)">
            <option value="all">{{ 'الكل' | t }}</option>
            @for (t of types; track t) {
              <option [value]="t">{{ meta[t].pluralAr | t }}</option>
            }
          </select>
        </div>
        <div>
          <label class="field-label" for="from">{{ 'من تاريخ' | t }}</label>
          <input id="from" type="date" class="input" [value]="from()" (change)="from.set($any($event.target).value)" />
        </div>
        <div>
          <label class="field-label" for="to">{{ 'إلى تاريخ' | t }}</label>
          <input id="to" type="date" class="input" [value]="to()" (change)="to.set($any($event.target).value)" />
        </div>
        <button type="button" class="btn btn-ghost" (click)="reset()" [disabled]="!hasFilters()">{{ 'مسح الفلاتر' | t }}</button>
      </div>
    </section>

    <section class="card p-0">
      <div class="flex items-center justify-between border-b border-slate-100 px-5 py-3 text-sm text-slate-500">
        <span>{{ '{a} من {b} مستند' | t: { a: filtered().length, b: all().length } }}</span>
        <span>{{ 'الإجمالي:' | t }} <b class="text-navy" dir="ltr">{{ filteredTotal() | egp }}</b></span>
      </div>

      @if (loading()) {
        <p class="py-12 text-center text-slate-400">{{ 'جاري التحميل…' | t }}</p>
      } @else if (!filtered().length) {
        <p class="py-12 text-center text-slate-500">{{ (all().length ? 'لا توجد نتائج مطابقة للبحث.' : 'لا توجد مستندات محفوظة بعد.') | t }}</p>
      } @else {
        <div class="hidden overflow-x-auto lg:block">
          <table class="w-full text-start text-[15px]">
            <thead class="bg-mist text-sm text-slate-500">
              <tr>
                <th class="px-5 py-3 text-start font-semibold">{{ 'رقم المستند' | t }}</th>
                <th class="px-3 py-3 text-start font-semibold">{{ 'النوع' | t }}</th>
                <th class="px-3 py-3 text-start font-semibold">{{ 'العميل' | t }}</th>
                <th class="px-3 py-3 text-start font-semibold">{{ 'المشروع' | t }}</th>
                <th class="px-3 py-3 text-start font-semibold">{{ 'التاريخ' | t }}</th>
                <th class="px-3 py-3 text-end font-semibold">{{ 'الإجمالي' | t }}</th>
                <th class="px-5 py-3"><span class="sr-only">{{ 'إجراءات' | t }}</span></th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @for (d of filtered(); track d.id) {
                <tr class="hover:bg-slate-50">
                  <td class="px-5 py-3 font-bold text-navy" dir="ltr" style="text-align: right">{{ d.number }}</td>
                  <td class="px-3 py-3"><span class="pill" [attr.data-type]="d.type">{{ d.type | docType }}</span></td>
                  <td class="max-w-56 truncate px-3 py-3" dir="auto">{{ d.customerName }}</td>
                  <td class="max-w-56 truncate px-3 py-3 text-slate-600" dir="auto">{{ d.projectName || '—' }}</td>
                  <td class="whitespace-nowrap px-3 py-3 text-slate-600">{{ d.date | arDate }}</td>
                  <td class="whitespace-nowrap px-3 py-3 text-end font-bold text-navy tabular-nums" dir="ltr" style="text-align: left">{{ d.grandTotal | egp }}</td>
                  <td class="px-5 py-2">
                    <div class="flex justify-end gap-1">
                      <button type="button" class="btn-icon" (click)="view(d)" [attr.aria-label]="('عرض' | t) + ' ' + d.number" [attr.title]="'عرض التفاصيل' | t"><app-icon name="eye" [size]="18" /></button>
                      <a class="btn-icon" [routerLink]="[meta[d.type].route, d.id]" [attr.aria-label]="('تعديل' | t) + ' ' + d.number" [attr.title]="'تعديل' | t"><app-icon name="edit" [size]="18" /></a>
                      <a class="btn-icon" [routerLink]="['/invoices', 'new']" [queryParams]="{ from: d.type + ':' + d.id }" [attr.aria-label]="('فاتورة جديدة من هذا المستند' | t) + ' ' + d.number" [attr.title]="'فاتورة جديدة من هذا المستند' | t"><app-icon name="plus" [size]="18" /></a>
                      <button type="button" class="btn-icon text-royal" (click)="download(d)" [attr.aria-label]="('تحميل PDF' | t) + ' ' + d.number" [attr.title]="'تحميل PDF' | t"><app-icon name="download" [size]="18" /></button>
                      <button type="button" class="btn-icon text-royal" (click)="download(d, 'png')" [attr.aria-label]="('تحميل PNG' | t) + ' ' + d.number" [attr.title]="'تحميل PNG' | t"><app-icon name="image" [size]="18" /></button>
                      <button type="button" class="btn-icon hover:text-red-700" (click)="remove(d)" [attr.aria-label]="('حذف' | t) + ' ' + d.number" [attr.title]="'حذف' | t"><app-icon name="trash" [size]="18" /></button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <ul class="divide-y divide-slate-100 lg:hidden">
          @for (d of filtered(); track d.id) {
            <li class="px-4 py-4">
              <div class="flex flex-wrap items-center gap-2">
                <span class="font-bold text-navy" dir="ltr">{{ d.number }}</span>
                <span class="pill" [attr.data-type]="d.type">{{ d.type | docType }}</span>
                <span class="ms-auto font-bold text-navy tabular-nums" dir="ltr">{{ d.grandTotal | egp }}</span>
              </div>
              <p class="mt-1 text-sm text-slate-600" dir="auto">{{ d.customerName }}@if (d.projectName) { · {{ d.projectName }} }</p>
              <p class="text-xs text-slate-400">{{ d.date | arDate }}</p>
              <div class="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                <button type="button" class="btn btn-secondary px-2 text-sm" (click)="view(d)">{{ 'عرض' | t }}</button>
                <a class="btn btn-secondary px-2 text-sm" [routerLink]="[meta[d.type].route, d.id]">{{ 'تعديل' | t }}</a>
                <a class="btn btn-secondary px-2 text-sm" [routerLink]="['/invoices', 'new']" [queryParams]="{ from: d.type + ':' + d.id }">{{ 'فاتورة' | t }}</a>
                <button type="button" class="btn btn-secondary px-2 text-sm text-royal" (click)="download(d)">PDF</button>
                <button type="button" class="btn btn-secondary px-2 text-sm text-royal" (click)="download(d, 'png')">PNG</button>
                <button type="button" class="btn btn-secondary px-2 text-sm text-red-700" (click)="remove(d)">{{ 'حذف' | t }}</button>
              </div>
            </li>
          }
        </ul>
      }
    </section>

    @if (selected(); as doc) {
      <div class="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-navy/40 p-0 sm:p-6" (click)="selected.set(null)">
        <article
          class="w-full max-w-3xl bg-white shadow-2xl sm:rounded-2xl"
          role="dialog"
          aria-modal="true"
          [attr.aria-label]="('تفاصيل' | t) + ' ' + doc.number"
          (click)="$event.stopPropagation()"
          (keydown.escape)="selected.set(null)"
        >
          <header class="flex flex-wrap items-center gap-3 border-b border-slate-100 p-5">
            <div class="min-w-0 flex-1">
              <span class="pill" [attr.data-type]="doc.type">{{ doc.type | docType }}</span>
              <h2 class="mt-1 text-xl font-bold text-navy" dir="ltr" style="text-align: right">{{ doc.number }}</h2>
              <p class="text-sm text-slate-500">{{ doc.date | arDate }}</p>
            </div>
            <button type="button" class="btn btn-primary" (click)="downloadDoc(doc)"><app-icon name="download" [size]="18" /> PDF</button>
            <button type="button" class="btn btn-secondary" (click)="downloadDoc(doc, 'png')"><app-icon name="image" [size]="18" /> PNG</button>
            <a class="btn btn-secondary" [routerLink]="[meta[doc.type].route, doc.id]"><app-icon name="edit" [size]="18" /> {{ 'تعديل' | t }}</a>
            <button type="button" class="btn-icon" (click)="selected.set(null)" [attr.aria-label]="'إغلاق' | t"><app-icon name="close" /></button>
          </header>

          <div class="grid gap-4 p-5 sm:grid-cols-2">
            <div class="rounded-xl bg-mist p-4">
              <p class="text-xs font-bold text-royal">{{ 'العميل' | t }}</p>
              <p class="mt-1 font-bold text-navy" dir="auto">{{ doc.customer.name }}</p>
              @if (doc.customer.attn) { <p class="text-sm text-slate-600" dir="auto">Attn: {{ doc.customer.attn }}</p> }
              @if (doc.customer.phone) { <p class="text-sm text-slate-600" dir="ltr" style="text-align: right">{{ doc.customer.phone }}</p> }
              @if (doc.customer.email) { <p class="text-sm text-slate-600" dir="ltr" style="text-align: right">{{ doc.customer.email }}</p> }
            </div>
            <div class="rounded-xl bg-mist p-4">
              <p class="text-xs font-bold text-royal">{{ 'المشروع' | t }}</p>
              <p class="mt-1 font-bold text-navy" dir="auto">{{ doc.project.name || '—' }}</p>
              @if (doc.project.address) { <p class="text-sm text-slate-600" dir="auto">{{ doc.project.address }}</p> }
            </div>
          </div>

          <div class="overflow-x-auto px-5">
            <table class="w-full text-[15px]">
              <thead>
                <tr class="bg-navy text-sm text-white">
                  <th class="rounded-s-lg px-3 py-2 text-start">#</th>
                  <th class="px-3 py-2 text-start">{{ 'الخدمة' | t }}</th>
                  <th class="px-3 py-2 text-center">{{ 'الكمية' | t }}</th>
                  <th class="px-3 py-2 text-end">{{ 'سعر الوحدة' | t }}</th>
                  <th class="rounded-e-lg px-3 py-2 text-end">{{ 'الإجمالي' | t }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (i of doc.items; track i.id; let n = $index) {
                  <tr class="align-top">
                    <td class="px-3 py-2 text-slate-400">{{ n + 1 }}</td>
                    <td class="px-3 py-2">
                      <p class="font-semibold text-navy" dir="auto">{{ i.title }}</p>
                      @if (i.details) {
                        <p class="whitespace-pre-line text-sm text-slate-500" dir="auto">{{ i.details }}</p>
                      }
                    </td>
                    <td class="px-3 py-2 text-center tabular-nums">{{ i.quantity ?? 1 }}</td>
                    <td class="px-3 py-2 tabular-nums" dir="ltr" style="text-align: left">{{ (i.unitPrice ?? i.amount) | egp: false }}</td>
                    <td class="px-3 py-2 font-semibold tabular-nums" dir="ltr" style="text-align: left">{{ i.amount | egp: false }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
          <dl class="mx-5 mt-3 space-y-1 px-4 text-sm">
            <div class="flex justify-between"><dt class="text-slate-500">Subtotal</dt><dd class="tabular-nums" dir="ltr">{{ doc.subtotal | egp }}</dd></div>
            @if (doc.discount) {
              <div class="flex justify-between"><dt class="text-slate-500">{{ 'خصم' | t }}</dt><dd class="tabular-nums text-orange-600" dir="ltr">-{{ doc.discount | egp }}</dd></div>
            }
            @if (doc.taxAmount) {
              <div class="flex justify-between"><dt class="text-slate-500">{{ 'ضريبة' | t }} {{ doc.taxRate }}%</dt><dd class="tabular-nums" dir="ltr">{{ doc.taxAmount | egp }}</dd></div>
            }
          </dl>
          <div class="mx-5 mt-3 flex items-center justify-between rounded-xl bg-gradient-to-l from-orange-600 to-orange-400 px-4 py-3 text-white">
            <span class="font-semibold">{{ 'الإجمالي' | t }}</span>
            <span class="text-lg font-bold tabular-nums" dir="ltr">{{ doc.grandTotal | egp }}</span>
          </div>

          @if (doc.extras; as x) {
            <div class="mx-5 mt-4 rounded-xl border border-slate-200 p-4">
              <p class="text-sm font-bold text-navy" dir="auto">{{ x.title }} <span class="font-normal text-slate-500">({{ 'منفصل' | t }} — {{ x.currency }})</span></p>
              @for (i of x.items; track i.id) {
                <div class="mt-2 flex justify-between gap-3 text-sm">
                  <span dir="auto">{{ i.title }}</span>
                  <span class="font-semibold tabular-nums" dir="ltr">{{ i.amount }} {{ x.currency }}</span>
                </div>
              }
            </div>
          }

          <div class="mx-5 mt-5 rounded-xl border border-royal/25 bg-royal/5 p-4">
            <app-copy-actions [sourceType]="doc.type" [sourceId]="doc.id" />
          </div>

          <div class="grid gap-4 p-5 text-sm">
            @if (doc.type === 'quotation' && doc.validity) {
              <p><b class="text-navy">{{ 'مدة الصلاحية:' | t }}</b> <span dir="auto">{{ doc.validity }}</span></p>
            }
            @if (doc.notes) {
              <div><b class="text-navy">{{ 'ملاحظات' | t }}</b><p class="mt-1 whitespace-pre-line text-slate-700" dir="auto">{{ doc.notes }}</p></div>
            }
            @if (doc.type === 'quotation' && doc.terms) {
              <div><b class="text-navy">{{ 'الشروط والأحكام' | t }}</b><p class="mt-1 whitespace-pre-line text-slate-700" dir="auto">{{ doc.terms }}</p></div>
            }
            <div class="rounded-xl border border-slate-200 p-4">
              <p class="flex items-center gap-2 font-bold text-navy"><app-icon name="shield" [size]="16" /> {{ 'بيانات الشركة المحفوظة في هذا المستند' | t }}</p>
              <dl class="mt-2 grid gap-x-6 gap-y-1 text-slate-600 sm:grid-cols-2">
                <div><dt class="inline text-slate-400">{{ 'الاسم:' | t }} </dt><dd class="inline" dir="auto">{{ doc.companySnapshot.nameEn }}</dd></div>
                <div><dt class="inline text-slate-400">{{ 'الهاتف:' | t }} </dt><dd class="inline" dir="ltr">{{ doc.companySnapshot.phone || '—' }}</dd></div>
                <div><dt class="inline text-slate-400">{{ 'البريد:' | t }} </dt><dd class="inline" dir="ltr">{{ doc.companySnapshot.email || '—' }}</dd></div>
                <div><dt class="inline text-slate-400">{{ 'العنوان:' | t }} </dt><dd class="inline" dir="auto">{{ doc.companySnapshot.address || '—' }}</dd></div>
              </dl>
              <p class="mt-2 text-xs text-slate-400">{{ 'تاريخ الإنشاء:' | t }} {{ doc.createdAt | arDate }} · {{ 'آخر تعديل:' | t }} {{ doc.updatedAt | arDate }}</p>
            </div>
          </div>
        </article>
      </div>
    }
  `,
})
export class DocumentHistoryComponent {
  private readonly documents = inject(DocumentService);
  private readonly actions = inject(DocumentActionsService);
  private readonly ui = inject(UiService);

  protected readonly types = DOCUMENT_TYPE_LIST;
  protected readonly meta = DOCUMENT_TYPES;

  protected readonly all = signal<DocumentIndexEntry[]>([]);
  protected readonly loading = signal(true);
  protected readonly query = signal('');
  protected readonly type = signal<DocumentType | 'all'>('all');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly selected = signal<AppDocument | null>(null);

  protected readonly hasFilters = computed(() => !!(this.query() || this.type() !== 'all' || this.from() || this.to()));

  protected readonly filtered = computed(() => {
    const q = normalizeDigits(this.query().trim().toLowerCase());
    const type = this.type();
    const from = this.from();
    const to = this.to();
    return this.all().filter((d) => {
      if (type !== 'all' && d.type !== type) return false;
      if (from && d.date < from) return false;
      if (to && d.date > to) return false;
      if (!q) return true;
      return (
        d.number.toLowerCase().includes(q) ||
        d.customerName.toLowerCase().includes(q) ||
        d.projectName.toLowerCase().includes(q)
      );
    });
  });

  protected readonly filteredTotal = computed(() => this.filtered().reduce((s, d) => s + d.grandTotal, 0));

  constructor() {
    effect(() => {
      this.documents.revision();
      void this.load();
    });
  }

  private async load(): Promise<void> {
    try {
      this.all.set(await this.documents.listIndex());
    } catch (err) {
      this.ui.error(errorMessage(err, 'تعذر تحميل السجل.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected setType(value: string): void {
    this.type.set(isDocumentType(value) ? value : 'all');
  }

  protected reset(): void {
    this.query.set('');
    this.type.set('all');
    this.from.set('');
    this.to.set('');
  }

  protected async view(d: DocumentIndexEntry): Promise<void> {
    const doc = await this.documents.get(d.type, d.id);
    if (doc) this.selected.set(doc);
    else this.ui.error('المستند غير موجود.');
  }

  protected download(d: DocumentIndexEntry, format: ExportFormat = 'pdf'): void {
    void this.actions.downloadById(d.type, d.id, format);
  }

  protected downloadDoc(doc: AppDocument, format: ExportFormat = 'pdf'): void {
    void this.actions.downloadDocument(doc, format);
  }

  protected async remove(d: DocumentIndexEntry): Promise<void> {
    const ok = await this.ui.confirm({
      title: `حذف ${DOCUMENT_TYPES[d.type].labelAr} ${d.number}`,
      message: `سيتم حذف هذا المستند نهائياً من الجهاز (العميل: ${d.customerName}).\nلن يُعاد استخدام رقمه لمستند جديد. لا يمكن التراجع عن الحذف.`,
      confirmText: 'حذف نهائياً',
      danger: true,
    });
    if (!ok) return;
    try {
      await this.documents.delete(d.type, d.id);
      if (this.selected()?.id === d.id) this.selected.set(null);
      this.ui.success(`تم حذف ${d.number}`);
    } catch (err) {
      this.ui.error(errorMessage(err, 'تعذر حذف المستند.'));
    }
  }
}
