import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CompanySettingsService, DEFAULT_LOGO_ON_DARK_URL, DEFAULT_LOGO_URL } from '../../core/services/company-settings.service';
import { BackupFile, BackupService, BackupValidationError } from '../../core/services/backup.service';
import { UiService, errorMessage } from '../../core/services/ui.service';
import { IconComponent } from '../../shared/components/icon.component';
import { ArDatePipe } from '../../shared/pipes/format.pipes';
import { readFileAsText, saveBlob } from '../../shared/utilities/file.utils';

@Component({
  selector: 'app-company-settings',
  imports: [ReactiveFormsModule, IconComponent, ArDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="page-title">إعدادات الشركة</h1>
        <p class="mt-1 text-slate-600">تظهر هذه البيانات في رأس وتذييل كل ملف PDF جديد.</p>
      </div>
      <button type="button" class="btn btn-primary" (click)="save()" [disabled]="saving()">
        <app-icon name="save" [size]="18" /> حفظ الإعدادات
      </button>
    </header>

    <p class="mb-5 flex items-start gap-2 rounded-xl bg-royal/5 px-4 py-3 text-sm leading-6 text-navy">
      <app-icon name="shield" [size]="18" class="mt-0.5 text-royal" />
      تعديل الإعدادات يؤثر على المستندات الجديدة فقط. المستندات المحفوظة سابقاً تحتفظ ببيانات الشركة كما كانت وقت إنشائها.
    </p>

    <form [formGroup]="form" (ngSubmit)="save()" class="grid gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]" novalidate>
      <section class="card self-start">
        <h2 class="card-title">شعار الشركة</h2>
        @for (slot of logoSlots; track slot.key) {
          <p class="field-label">{{ slot.label }}</p>
          <div class="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 p-4" [class]="slot.dark ? 'bg-navy' : 'bg-white'">
            @if (slot.key === 'logo' ? logo() : logoOnDark(); as src) {
              <img [src]="src" [alt]="slot.label" class="max-h-full max-w-full object-contain" />
            } @else {
              <span class="text-sm text-slate-400">لا يوجد شعار</span>
            }
          </div>
          <div class="mb-6 mt-3 grid gap-2">
            <label class="btn btn-secondary w-full cursor-pointer">
              <app-icon name="upload" [size]="18" /> رفع / استبدال
              <input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp,image/svg+xml" (change)="onLogo($event, slot.key)" />
            </label>
            <button type="button" class="btn btn-ghost w-full" (click)="restoreLogo(slot.key)">استخدام الشعار الأصلي</button>
          </div>
        }
        <p class="field-hint">الشعار يُحفظ بأبعاده الأصلية بدون تمطيط. الأفضل PNG بخلفية شفافة.</p>
      </section>

      <div class="min-w-0 space-y-5">
        <section class="card">
          <h2 class="card-title">بيانات الشركة</h2>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="field-label" for="nameEn">اسم الشركة (إنجليزي) <span class="text-red-600">*</span></label>
              <input id="nameEn" class="input text-left" dir="ltr" formControlName="nameEn" [class.input-error]="form.controls.nameEn.invalid && form.controls.nameEn.touched" />
              @if (form.controls.nameEn.invalid && form.controls.nameEn.touched) {
                <p class="field-error">اسم الشركة بالإنجليزي مطلوب لأنه يظهر في ملفات PDF</p>
              }
            </div>
            <div>
              <label class="field-label" for="nameAr">اسم الشركة (عربي) <span class="field-optional">(اختياري)</span></label>
              <input id="nameAr" class="input" formControlName="nameAr" />
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="address">العنوان</label>
              <input id="address" class="input" dir="auto" formControlName="address" />
            </div>
            <div>
              <label class="field-label" for="phone">رقم الهاتف</label>
              <input id="phone" class="input text-left" dir="ltr" inputmode="tel" formControlName="phone" />
            </div>
            <div>
              <label class="field-label" for="email">البريد الإلكتروني</label>
              <input id="email" class="input text-left" dir="ltr" type="email" formControlName="email" [class.input-error]="form.controls.email.invalid && form.controls.email.touched" />
              @if (form.controls.email.invalid && form.controls.email.touched) {
                <p class="field-error">صيغة البريد الإلكتروني غير صحيحة</p>
              }
            </div>
            <div>
              <label class="field-label" for="taxNumber">رقم التسجيل الضريبي <span class="field-optional">(اختياري)</span></label>
              <input id="taxNumber" class="input text-left" dir="ltr" formControlName="taxNumber" />
            </div>
            <div>
              <label class="field-label" for="commercialRegNumber">رقم السجل التجاري <span class="field-optional">(اختياري)</span></label>
              <input id="commercialRegNumber" class="input text-left" dir="ltr" formControlName="commercialRegNumber" />
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="additionalInfo">معلومات إضافية <span class="field-optional">(اختياري — تظهر تحت بيانات الشركة)</span></label>
              <input id="additionalInfo" class="input" dir="auto" formControlName="additionalInfo" placeholder="مثال: الموقع الإلكتروني أو أرقام إضافية" />
            </div>
          </div>
        </section>

        <section class="card">
          <h2 class="card-title">إعدادات المستندات</h2>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="field-label" for="currency">العملة</label>
              <input id="currency" class="input bg-mist text-left" dir="ltr" value="EGP — جنيه مصري" disabled />
            </div>
            <div>
              <label class="field-label" for="validity">مدة صلاحية عرض السعر الافتراضية</label>
              <input id="validity" class="input" dir="auto" formControlName="defaultQuotationValidity" placeholder="مثال: 15 يوم من تاريخه" />
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="footerNote">جملة التذييل في الفاتورة</label>
              <input id="footerNote" class="input" dir="auto" formControlName="footerNote" placeholder="Thank you for your business!" />
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="defaultNotes">الملاحظات الافتراضية</label>
              <textarea id="defaultNotes" rows="3" class="input leading-7" dir="auto" formControlName="defaultNotes"></textarea>
              <p class="field-hint">تُضاف تلقائياً لكل مستند جديد ويمكن تعديلها داخل المستند.</p>
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="defaultTerms">الشروط والأحكام الافتراضية لعروض الأسعار</label>
              <textarea id="defaultTerms" rows="4" class="input leading-7" dir="auto" formControlName="defaultQuotationTerms"></textarea>
            </div>
          </div>
        </section>

        <section class="card" formGroupName="signature">
          <h2 class="card-title">قسم التوقيع في ملفات PDF</h2>
          <div class="grid gap-3">
            <label class="check"><input type="checkbox" formControlName="enabled" /> إظهار قسم التوقيع في آخر الفاتورة / عرض السعر</label>
          </div>
          @if (form.controls.signature.controls.enabled.value) {
          <div class="mt-3 grid gap-3 border-t border-slate-100 pt-3">
            <label class="check"><input type="checkbox" formControlName="showCompanyStamp" /> إظهار مكان لختم الشركة</label>
            <label class="check"><input type="checkbox" formControlName="showCustomerSignature" /> إظهار توقيع موافقة العميل في عروض الأسعار</label>
            <label class="check"><input type="checkbox" formControlName="showSignatoryName" /> طباعة اسم ووظيفة المسؤول تحت التوقيع</label>
          </div>
          @if (form.controls.signature.controls.showSignatoryName.value) {
            <div class="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label class="field-label" for="signatoryName">اسم المسؤول</label>
                <input id="signatoryName" class="input" dir="auto" formControlName="signatoryName" />
              </div>
              <div>
                <label class="field-label" for="signatoryTitle">الوظيفة</label>
                <input id="signatoryTitle" class="input" dir="auto" formControlName="signatoryTitle" placeholder="General Manager" />
              </div>
            </div>
          }
          }
        </section>

        <div class="flex justify-end">
          <button type="submit" class="btn btn-primary" [disabled]="saving()"><app-icon name="save" [size]="18" /> حفظ الإعدادات</button>
        </div>

        <section class="card scroll-mt-6" id="backup">
          <h2 class="card-title">النسخ الاحتياطي والاستعادة</h2>
          <p class="text-sm leading-6 text-slate-600">
            كل البيانات محفوظة على هذا الجهاز. النسخة الاحتياطية ملف واحد (JSON) فيه إعدادات الشركة وكل الفواتير وعروض الأسعار وأرقامها.
            احفظه على Google Drive أو فلاشة، واستخدمه لنقل البيانات لجهاز آخر.
          </p>
          <div class="mt-4 flex flex-wrap gap-2">
            <button type="button" class="btn btn-primary" (click)="exportBackup()" [disabled]="working()">
              <app-icon name="download" [size]="18" /> تنزيل نسخة احتياطية
            </button>
            <label class="btn btn-secondary cursor-pointer" [class.pointer-events-none]="working()">
              <app-icon name="upload" [size]="18" /> استيراد نسخة احتياطية
              <input type="file" class="sr-only" accept="application/json,.json" (change)="onBackupFile($event)" />
            </label>
          </div>

          @if (pending(); as p) {
            <div class="mt-5 rounded-xl border border-royal/30 bg-royal/5 p-4">
              <p class="font-bold text-navy">محتوى الملف</p>
              <p class="mt-1 text-sm text-slate-700">
                {{ p.data.invoices.length }} فاتورة · {{ p.data.quotations.length }} عرض سعر
                @if (p.exportedAt) { — تاريخ النسخة: {{ p.exportedAt | arDate }} }
              </p>
              <fieldset class="mt-3 grid gap-2 text-sm">
                <legend class="sr-only">طريقة الاستيراد</legend>
                <label class="check"><input type="radio" name="mode" [checked]="mode() === 'merge'" (change)="mode.set('merge')" />
                  دمج: إضافة المستندات غير الموجودة فقط، مع الإبقاء على بياناتك الحالية وإعداداتك</label>
                <label class="check"><input type="radio" name="mode" [checked]="mode() === 'replace'" (change)="mode.set('replace')" />
                  استبدال كامل: مسح البيانات الحالية واستعادة النسخة كما هي (يتم تنزيل نسخة من بياناتك الحالية أولاً)</label>
              </fieldset>
              <div class="mt-4 flex flex-wrap gap-2">
                <button type="button" class="btn btn-primary" (click)="runImport()" [disabled]="working()">استيراد</button>
                <button type="button" class="btn btn-ghost" (click)="pending.set(null)">إلغاء</button>
              </div>
            </div>
          }
        </section>
      </div>
    </form>
  `,
})
export class CompanySettingsComponent implements OnInit {
  private readonly settingsService = inject(CompanySettingsService);
  private readonly backup = inject(BackupService);
  private readonly ui = inject(UiService);

  protected readonly logo = signal('');
  protected readonly logoOnDark = signal('');
  protected readonly logoSlots = [
    { key: 'logo' as const, label: 'الشعار العادي (التطبيق — خلفية فاتحة)', dark: false },
    { key: 'logoOnDark' as const, label: 'الشعار الأبيض (رأس الفاتورة الكحلي)', dark: true },
  ];
  protected readonly saving = signal(false);
  protected readonly working = signal(false);
  protected readonly pending = signal<BackupFile | null>(null);
  protected readonly mode = signal<'merge' | 'replace'>('merge');

  protected readonly form = new FormGroup({
    nameEn: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    nameAr: new FormControl('', { nonNullable: true }),
    address: new FormControl('', { nonNullable: true }),
    phone: new FormControl('', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.email] }),
    taxNumber: new FormControl('', { nonNullable: true }),
    commercialRegNumber: new FormControl('', { nonNullable: true }),
    additionalInfo: new FormControl('', { nonNullable: true }),
    defaultNotes: new FormControl('', { nonNullable: true }),
    defaultQuotationTerms: new FormControl('', { nonNullable: true }),
    defaultQuotationValidity: new FormControl('', { nonNullable: true }),
    footerNote: new FormControl('', { nonNullable: true }),
    signature: new FormGroup({
      enabled: new FormControl(false, { nonNullable: true }),
      showSignatoryName: new FormControl(false, { nonNullable: true }),
      signatoryName: new FormControl('', { nonNullable: true }),
      signatoryTitle: new FormControl('', { nonNullable: true }),
      showCompanyStamp: new FormControl(true, { nonNullable: true }),
      showCustomerSignature: new FormControl(true, { nonNullable: true }),
    }),
  });

  async ngOnInit(): Promise<void> {
    const s = this.settingsService.settings() ?? (await this.settingsService.load());
    this.form.reset({
      nameEn: s.nameEn,
      nameAr: s.nameAr,
      address: s.address,
      phone: s.phone,
      email: s.email,
      taxNumber: s.taxNumber,
      commercialRegNumber: s.commercialRegNumber,
      additionalInfo: s.additionalInfo,
      defaultNotes: s.defaultNotes,
      defaultQuotationTerms: s.defaultQuotationTerms,
      defaultQuotationValidity: s.defaultQuotationValidity,
      footerNote: s.footerNote,
      signature: s.signature,
    });
    this.logo.set(s.logo);
    this.logoOnDark.set(s.logoOnDark);
  }

  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      this.ui.error('راجع الحقول المُعلَّمة باللون الأحمر.');
      return;
    }
    this.saving.set(true);
    try {
      const v = this.form.getRawValue();
      const trimmed = Object.fromEntries(
        Object.entries(v).map(([k, val]) => [k, typeof val === 'string' ? val.trim() : val]),
      ) as typeof v;
      await this.settingsService.save({ ...trimmed, logo: this.logo(), logoOnDark: this.logoOnDark() });
      this.form.markAsPristine();
      this.ui.success('تم حفظ إعدادات الشركة');
    } catch (err) {
      this.ui.error(errorMessage(err, 'تعذر حفظ الإعدادات.'));
    } finally {
      this.saving.set(false);
    }
  }

  protected async onLogo(event: Event, key: 'logo' | 'logoOnDark'): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const png = await this.settingsService.prepareLogo(file);
      (key === 'logo' ? this.logo : this.logoOnDark).set(png);
      await this.settingsService.save({ [key]: png });
      this.ui.success('تم تحديث الشعار');
    } catch (err) {
      this.ui.error(errorMessage(err, 'تعذر قراءة صورة الشعار.'));
    }
  }

  protected async restoreLogo(key: 'logo' | 'logoOnDark'): Promise<void> {
    const logo = await this.settingsService.loadDefaultLogo(key === 'logo' ? DEFAULT_LOGO_URL : DEFAULT_LOGO_ON_DARK_URL);
    if (!logo) {
      this.ui.error('تعذر تحميل الشعار الأصلي.');
      return;
    }
    (key === 'logo' ? this.logo : this.logoOnDark).set(logo);
    await this.settingsService.save({ [key]: logo });
    this.ui.success('تمت استعادة الشعار الأصلي');
  }

  protected async exportBackup(): Promise<void> {
    this.working.set(true);
    try {
      const { blob, fileName, count } = await this.backup.exportBlob();
      saveBlob(blob, fileName);
      this.ui.success(`تم تنزيل النسخة الاحتياطية (${count} مستند)`);
    } catch (err) {
      this.ui.error(errorMessage(err, 'تعذر إنشاء النسخة الاحتياطية.'));
    } finally {
      this.working.set(false);
    }
  }

  protected async onBackupFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      if (file.size > 200 * 1024 * 1024) throw new BackupValidationError('حجم الملف كبير جداً.');
      this.pending.set(this.backup.parse(await readFileAsText(file)));
      this.mode.set('merge');
    } catch (err) {
      this.pending.set(null);
      this.ui.error(errorMessage(err, 'الملف غير صالح.'));
    }
  }

  protected async runImport(): Promise<void> {
    const backup = this.pending();
    if (!backup) return;
    const replace = this.mode() === 'replace';
    const ok = await this.ui.confirm(
      replace
        ? {
            title: 'استبدال كل البيانات؟',
            message: 'سيتم مسح كل المستندات والإعدادات الحالية واستبدالها بمحتوى النسخة الاحتياطية.\nسيتم تنزيل نسخة من بياناتك الحالية أولاً للأمان.',
            confirmText: 'تنزيل نسخة ثم الاستبدال',
            danger: true,
          }
        : {
            title: 'دمج النسخة الاحتياطية؟',
            message: 'سيتم إضافة المستندات غير الموجودة فقط. لن يتم حذف أو تعديل أي مستند حالي.',
            confirmText: 'دمج',
          },
    );
    if (!ok) return;
    this.working.set(true);
    try {
      if (replace) {
        const safety = await this.backup.exportBlob();
        saveBlob(safety.blob, safety.fileName.replace('.json', '-before-restore.json'));
      }
      const result = await this.backup.restore(backup, this.mode());
      this.pending.set(null);
      await this.ngOnInit();
      const skipped = result.skipped.length ? ` · تم تخطي ${result.skipped.length} مستند موجود مسبقاً` : '';
      this.ui.success(`تم استيراد ${result.imported} مستند${skipped}`);
    } catch (err) {
      this.ui.error(errorMessage(err, 'تعذر الاستيراد.'));
    } finally {
      this.working.set(false);
    }
  }
}
