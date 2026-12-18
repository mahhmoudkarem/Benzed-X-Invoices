import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DocumentIndexEntry, DocumentType } from '../../core/models/document.models';
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LIST } from '../../core/models/document-types';
import { CompanySettingsService } from '../../core/services/company-settings.service';
import { DocumentService } from '../../core/services/document.service';
import { DocumentActionsService } from '../../core/services/document-actions.service';
import { IndexedDbService } from '../../core/services/indexed-db.service';
import { LAST_BACKUP_META_KEY } from '../../core/services/backup.service';
import { UiService, errorMessage } from '../../core/services/ui.service';
import { IconComponent } from '../../shared/components/icon.component';
import { ArDatePipe, DocTypePipe, EgpPipe } from '../../shared/pipes/format.pipes';
import { TPipe } from '../../core/i18n/t.pipe';

const ACTION_ICONS: Record<DocumentType, string> = { quotation: 'quote', invoice: 'invoice' };
const ACTION_HINTS: Record<DocumentType, string> = {
  invoice: 'خدمات بتفاصيلها ومبالغها، بنفس شكل فاتورة Benzed X',
  quotation: 'عرض سعر للعميل قبل بدء الشغل',
};

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, IconComponent, EgpPipe, ArDatePipe, DocTypePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="card flex flex-col gap-5 sm:flex-row sm:items-center">
      <div class="flex h-24 w-24 shrink-0 items-center justify-center rounded-xl border border-slate-100 bg-white p-2">
        @if (settings()?.logo) {
          <img [src]="settings()!.logo" [attr.alt]="'شعار الشركة' | t" class="max-h-full max-w-full object-contain" />
        }
      </div>
      <div class="min-w-0 flex-1">
        <p class="text-sm font-semibold text-royal">{{ greeting() | t }}</p>
        <h1 class="page-title mt-1">{{ 'أهلاً بك في نظام فواتير Benzed X' | t }}</h1>
        <p class="mt-1 text-slate-600" dir="auto">{{ settings()?.nameEn }}</p>
      </div>
      <div class="rounded-xl bg-mist px-5 py-3 text-center sm:text-start">
        <p class="text-sm text-slate-500">{{ 'إجمالي المستندات المحفوظة' | t }}</p>
        <p class="text-3xl font-bold text-navy">{{ docs().length }}</p>
      </div>
    </section>

    @if (missingCompanyInfo()) {
      <a routerLink="/settings" class="mt-4 flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 hover:bg-amber-100">
        <app-icon name="alert" />
        <span class="flex-1">{{ 'أكمل بيانات الشركة (العنوان، الهاتف، البريد) لتظهر في ملفات PDF.' | t }}</span>
        <span class="font-semibold">{{ 'إعدادات الشركة' | t }}</span>
      </a>
    }

    <h2 class="mb-3 mt-8 text-lg font-bold text-navy">{{ 'إنشاء مستند جديد' | t }}</h2>
    <div class="grid gap-4 md:grid-cols-2">
      @for (t of types; track t) {
        <a
          [routerLink]="[meta[t].route, 'new']"
          class="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-royal hover:shadow-md"
        >
          <span class="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-navy text-white transition group-hover:bg-royal">
            <app-icon [name]="icons[t]" [size]="26" />
          </span>
          <span class="min-w-0 flex-1">
            <span class="block text-lg font-bold text-navy">{{ meta[t].newLabelAr | t }}</span>
            <span class="block text-sm text-slate-500">{{ hints[t] | t }}</span>
          </span>
          <span class="rounded-full bg-mist px-2.5 py-1 text-sm font-semibold text-slate-600" [attr.aria-label]="'عدد {x}' | t: { x: meta[t].pluralAr | t }">
            {{ counts()[t] }}
          </span>
        </a>
      }
    </div>

    <div class="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section class="card min-w-0">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="card-title mb-0">{{ 'آخر المستندات' | t }}</h2>
          <a routerLink="/history" class="text-sm font-semibold text-royal hover:underline">{{ 'عرض السجل كاملاً' | t }}</a>
        </div>
        @if (loading()) {
          <p class="py-8 text-center text-slate-400">{{ 'جاري التحميل…' | t }}</p>
        } @else if (!recent().length) {
          <div class="py-10 text-center">
            <p class="text-slate-500">{{ 'لا توجد مستندات بعد. ابدأ بإنشاء أول فاتورة.' | t }}</p>
            <a routerLink="/invoices/new" class="btn btn-primary mt-4"><app-icon name="plus" [size]="18" /> {{ 'فاتورة جديدة' | t }}</a>
          </div>
        } @else {
          <ul class="divide-y divide-slate-100">
            @for (d of recent(); track d.id) {
              <li class="flex flex-wrap items-center gap-3 py-3">
                <a [routerLink]="[meta[d.type].route, d.id]" class="min-w-0 flex-1">
                  <span class="flex flex-wrap items-center gap-2">
                    <span class="font-bold text-navy" dir="ltr">{{ d.number }}</span>
                    <span class="pill" [attr.data-type]="d.type">{{ d.type | docType }}</span>
                  </span>
                  <span class="mt-0.5 block truncate text-sm text-slate-500" dir="auto">
                    {{ d.customerName }}@if (d.projectName) { · {{ d.projectName }} } · {{ d.date | arDate }}
                  </span>
                </a>
                <span class="font-bold text-navy tabular-nums" dir="ltr">{{ d.grandTotal | egp }}</span>
                <button type="button" class="btn-icon text-royal" (click)="download(d)" [attr.aria-label]="('تحميل PDF' | t) + ' ' + d.number">
                  <app-icon name="download" [size]="18" />
                </button>
              </li>
            }
          </ul>
        }
      </section>

      <aside class="card self-start">
        <div class="flex items-center gap-2">
          <app-icon name="shield" class="text-royal" />
          <h2 class="card-title mb-0">{{ 'حماية بياناتك' | t }}</h2>
        </div>
        <p class="mt-2 text-sm leading-6 text-slate-600">
          {{ 'المستندات محفوظة على هذا الجهاز فقط. اعمل نسخة احتياطية بانتظام واحتفظ بها في مكان آمن.' | t }}
        </p>
        <p class="mt-3 text-sm">
          <span class="text-slate-500">{{ 'آخر نسخة احتياطية:' | t }}</span>
          <span class="font-semibold" [class]="backupOverdue() ? 'text-amber-700' : 'text-navy'">
            {{ lastBackup() ? (lastBackup() | arDate) : ('لم تُعمل بعد' | t) }}
          </span>
        </p>
        <a routerLink="/settings" fragment="backup" class="btn btn-secondary mt-4 w-full">{{ 'النسخ الاحتياطي' | t }}</a>
      </aside>
    </div>
  `,
})
export class DashboardComponent {
  private readonly documents = inject(DocumentService);
  private readonly actions = inject(DocumentActionsService);
  private readonly idb = inject(IndexedDbService);
  private readonly ui = inject(UiService);
  protected readonly settings = inject(CompanySettingsService).settings;

  protected readonly types = DOCUMENT_TYPE_LIST;
  protected readonly meta = DOCUMENT_TYPES;
  protected readonly icons = ACTION_ICONS;
  protected readonly hints = ACTION_HINTS;

  protected readonly docs = signal<DocumentIndexEntry[]>([]);
  protected readonly loading = signal(true);
  protected readonly lastBackup = signal<string | null>(null);

  protected readonly recent = computed(() => this.docs().slice(0, 6));
  protected readonly counts = computed(() => {
    const c: Record<DocumentType, number> = { quotation: 0, invoice: 0 };
    for (const d of this.docs()) c[d.type]++;
    return c;
  });
  protected readonly missingCompanyInfo = computed(() => {
    const s = this.settings();
    return !!s && !s.address && !s.phone && !s.email;
  });
  protected readonly backupOverdue = computed(() => {
    const last = this.lastBackup();
    if (!this.docs().length) return false;
    return !last || Date.now() - new Date(last).getTime() > 7 * 24 * 3600 * 1000;
  });
  protected readonly greeting = computed(() => {
    const h = new Date().getHours();
    return h < 12 ? 'صباح الخير' : 'مساء الخير';
  });

  constructor() {
    effect(() => {
      this.documents.revision();
      void this.load();
    });

  }

  private async load(): Promise<void> {
    try {
      const [docs, last] = await Promise.all([this.documents.listIndex(), this.idb.getMeta(LAST_BACKUP_META_KEY)]);
      this.docs.set(docs);
      this.lastBackup.set(last);
    } catch (err) {
      this.ui.error(errorMessage(err, 'تعذر تحميل المستندات.'));
    } finally {
      this.loading.set(false);
    }
  }

  protected download(d: DocumentIndexEntry): void {
    void this.actions.downloadById(d.type, d.id);
  }
}
