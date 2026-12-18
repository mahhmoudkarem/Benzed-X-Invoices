import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CatalogService } from '../../core/models/document.models';
import { DEFAULT_SERVICES } from '../../core/models/default-services';
import { SERVICE_ICONS } from '../../shared/utilities/pdf-icons';
import { createId } from '../../shared/utilities/id.utils';
import { toNumber } from '../../shared/utilities/number.utils';
import { CompanySettingsService, DEFAULT_LOGO_ON_DARK_URL, DEFAULT_LOGO_URL } from '../../core/services/company-settings.service';
import { BackupFile, BackupService, BackupValidationError } from '../../core/services/backup.service';
import { UiService, errorMessage } from '../../core/services/ui.service';
import { IconComponent } from '../../shared/components/icon.component';
import { ArDatePipe } from '../../shared/pipes/format.pipes';
import { readFileAsText, saveBlob } from '../../shared/utilities/file.utils';
import { TPipe } from '../../core/i18n/t.pipe';

type ServiceGroup = FormGroup<{
  id: FormControl<string>;
  title: FormControl<string>;
  description: FormControl<string>;
  titleAr: FormControl<string>;
  descriptionAr: FormControl<string>;
  icon: FormControl<string>;
  unitPrice: FormControl<string>;
}>;

function serviceGroup(x: CatalogService): ServiceGroup {
  return new FormGroup({
    id: new FormControl(x.id || createId(), { nonNullable: true }),
    title: new FormControl(x.title, { nonNullable: true }),
    description: new FormControl(x.description, { nonNullable: true }),
    titleAr: new FormControl(x.titleAr ?? '', { nonNullable: true }),
    descriptionAr: new FormControl(x.descriptionAr ?? '', { nonNullable: true }),
    icon: new FormControl(x.icon || 'sparkles', { nonNullable: true }),
    unitPrice: new FormControl(x.unitPrice ? String(x.unitPrice) : '', { nonNullable: true }),
  });
}

@Component({
  selector: 'app-company-settings',
  imports: [ReactiveFormsModule, IconComponent, ArDatePipe, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 class="page-title">{{ 'إعدادات الشركة' | t }}</h1>
        <p class="mt-1 text-slate-600">{{ 'تظهر هذه البيانات في رأس وتذييل كل ملف PDF جديد.' | t }}</p>
      </div>
      <button type="button" class="btn btn-primary" (click)="save()" [disabled]="saving()">
        <app-icon name="save" [size]="18" /> {{ 'حفظ الإعدادات' | t }}
      </button>
    </header>

    <p class="mb-5 flex items-start gap-2 rounded-xl bg-royal/5 px-4 py-3 text-sm leading-6 text-navy">
      <app-icon name="shield" [size]="18" class="mt-0.5 text-royal" />
      {{ 'تعديل الإعدادات يؤثر على المستندات الجديدة فقط. المستندات المحفوظة سابقاً تحتفظ ببيانات الشركة كما كانت وقت إنشائها.' | t }}
    </p>

    <form [formGroup]="form" (ngSubmit)="save()" class="grid gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]" novalidate>
      <section class="card self-start">
        <h2 class="card-title">{{ 'شعار الشركة' | t }}</h2>
        @for (slot of logoSlots; track slot.key) {
          <p class="field-label">{{ slot.label | t }}</p>
          <div class="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-300 p-4" [class]="slot.dark ? 'bg-navy' : 'bg-white'">
            @if (slot.key === 'logo' ? logo() : logoOnDark(); as src) {
              <img [src]="src" [alt]="slot.label | t" class="max-h-full max-w-full object-contain" />
            } @else {
              <span class="text-sm text-slate-400">{{ 'لا يوجد شعار' | t }}</span>
            }
          </div>
          <div class="mb-6 mt-3 grid gap-2">
            <label class="btn btn-secondary w-full cursor-pointer">
              <app-icon name="upload" [size]="18" /> {{ 'رفع / استبدال' | t }}
              <input type="file" class="sr-only" accept="image/png,image/jpeg,image/webp,image/svg+xml" (change)="onLogo($event, slot.key)" />
            </label>
            <button type="button" class="btn btn-ghost w-full" (click)="restoreLogo(slot.key)">{{ 'استخدام الشعار الأصلي' | t }}</button>
          </div>
        }
        <p class="field-hint">{{ 'الشعار يُحفظ بأبعاده الأصلية بدون تمطيط. الأفضل PNG بخلفية شفافة.' | t }}</p>
      </section>

      <div class="min-w-0 space-y-5">
        <section class="card">
          <h2 class="card-title">{{ 'بيانات الشركة' | t }}</h2>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="field-label" for="nameEn">{{ 'اسم الشركة (إنجليزي)' | t }} <span class="text-red-600">*</span></label>
              <input id="nameEn" class="input text-left" dir="ltr" formControlName="nameEn" [class.input-error]="form.controls.nameEn.invalid && form.controls.nameEn.touched" />
              @if (form.controls.nameEn.invalid && form.controls.nameEn.touched) {
                <p class="field-error">{{ 'اسم الشركة بالإنجليزي مطلوب لأنه يظهر في ملفات PDF' | t }}</p>
              }
            </div>
            <div>
              <label class="field-label" for="nameAr">{{ 'اسم الشركة (عربي)' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
              <input id="nameAr" class="input" formControlName="nameAr" />
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="address">{{ 'العنوان' | t }}</label>
              <input id="address" class="input" dir="auto" formControlName="address" />
            </div>
            <div>
              <label class="field-label" for="phone">{{ 'رقم الهاتف' | t }}</label>
              <input id="phone" class="input text-left" dir="ltr" inputmode="tel" formControlName="phone" />
            </div>
            <div>
              <label class="field-label" for="email">{{ 'البريد الإلكتروني' | t }}</label>
              <input id="email" class="input text-left" dir="ltr" type="email" formControlName="email" [class.input-error]="form.controls.email.invalid && form.controls.email.touched" />
              @if (form.controls.email.invalid && form.controls.email.touched) {
                <p class="field-error">{{ 'صيغة البريد الإلكتروني غير صحيحة' | t }}</p>
              }
            </div>
            <div>
              <label class="field-label" for="taxNumber">{{ 'رقم التسجيل الضريبي' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
              <input id="taxNumber" class="input text-left" dir="ltr" formControlName="taxNumber" />
            </div>
            <div>
              <label class="field-label" for="commercialRegNumber">{{ 'رقم السجل التجاري' | t }} <span class="field-optional">{{ '(اختياري)' | t }}</span></label>
              <input id="commercialRegNumber" class="input text-left" dir="ltr" formControlName="commercialRegNumber" />
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="additionalInfo">{{ 'معلومات إضافية' | t }} <span class="field-optional">{{ '(اختياري — تظهر تحت بيانات الشركة)' | t }}</span></label>
              <input id="additionalInfo" class="input" dir="auto" formControlName="additionalInfo" />
            </div>
          </div>
        </section>

        <section class="card">
          <h2 class="card-title">{{ 'إعدادات المستندات' | t }}</h2>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="field-label" for="currency">{{ 'العملة' | t }}</label>
              <input id="currency" class="input bg-mist text-left" dir="ltr" [value]="'EGP — جنيه مصري' | t" disabled />
            </div>
            <div>
              <label class="field-label" for="validity">{{ 'مدة صلاحية عرض السعر الافتراضية' | t }}</label>
              <input id="validity" class="input" dir="auto" formControlName="defaultQuotationValidity" />
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="defaultNotes">{{ 'الملاحظات الافتراضية' | t }}</label>
              <textarea id="defaultNotes" rows="3" class="input leading-7" dir="auto" formControlName="defaultNotes"></textarea>
              <p class="field-hint">{{ 'تُضاف تلقائياً لكل مستند جديد ويمكن تعديلها داخل المستند.' | t }}</p>
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="defaultNotesAr">{{ 'الملاحظات الافتراضية (للفواتير العربي)' | t }}</label>
              <textarea id="defaultNotesAr" rows="3" class="input leading-7" dir="rtl" formControlName="defaultNotesAr"></textarea>
            </div>
            <div class="sm:col-span-2">
              <label class="field-label" for="defaultTerms">{{ 'الشروط والأحكام الافتراضية لعروض الأسعار' | t }}</label>
              <textarea id="defaultTerms" rows="4" class="input leading-7" dir="auto" formControlName="defaultQuotationTerms"></textarea>
            </div>
          </div>
        </section>

        <section class="card">
          <h2 class="card-title">{{ 'رأس الفاتورة' | t }}</h2>
          <div class="grid gap-4 sm:grid-cols-3">
            <div>
              <label class="field-label" for="wordmarkMain">{{ 'الاسم الكبير' | t }}</label>
              <input id="wordmarkMain" class="input text-left font-bold" dir="ltr" formControlName="wordmarkMain" />
            </div>
            <div>
              <label class="field-label" for="wordmarkAccent">{{ 'الحرف الملوّن' | t }}</label>
              <input id="wordmarkAccent" class="input text-left font-bold text-orange-600" dir="ltr" formControlName="wordmarkAccent" />
            </div>
            <div>
              <label class="field-label" for="wordmarkSub">{{ 'السطر التاني' | t }}</label>
              <input id="wordmarkSub" class="input text-left" dir="ltr" formControlName="wordmarkSub" />
            </div>
            <div class="sm:col-span-3">
              <label class="field-label" for="tagline">{{ 'الوصف (يمين الهيدر)' | t }}</label>
              <input id="tagline" class="input text-left" dir="ltr" formControlName="tagline" />
            </div>
            <div class="sm:col-span-3">
              <label class="field-label" for="taglineAr">{{ 'الوصف (عربي)' | t }}</label>
              <input id="taglineAr" class="input" dir="rtl" formControlName="taglineAr" />
            </div>
            <div class="sm:col-span-3">
              <label class="field-label" for="servicesLine">{{ 'سطر الخدمات' | t }}</label>
              <input id="servicesLine" class="input text-left" dir="ltr" formControlName="servicesLine" />
            </div>
            <div class="sm:col-span-3">
              <label class="field-label" for="servicesLineAr">{{ 'سطر الخدمات (عربي)' | t }}</label>
              <input id="servicesLineAr" class="input" dir="rtl" formControlName="servicesLineAr" />
            </div>
            <div class="sm:col-span-3">
              <label class="field-label" for="website">{{ 'الموقع الإلكتروني' | t }} <span class="field-optional">{{ '(يظهر في الفوتر)' | t }}</span></label>
              <input id="website" class="input text-left" dir="ltr" formControlName="website" />
            </div>
          </div>
        </section>

        <section class="card">
          <h2 class="card-title">{{ 'الضريبة وتاريخ الاستحقاق' | t }}</h2>
          <div class="grid gap-4 sm:grid-cols-3">
            <label class="check self-end pb-3"><input type="checkbox" formControlName="defaultTaxEnabled" /> {{ 'إضافة ضريبة للفواتير الجديدة' | t }}</label>
            <div>
              <label class="field-label" for="defaultTaxRate">{{ 'نسبة الضريبة %' | t }}</label>
              <input id="defaultTaxRate" class="input text-left" dir="ltr" inputmode="decimal" formControlName="defaultTaxRate" />
            </div>
            <div>
              <label class="field-label" for="defaultDueDays">{{ 'الاستحقاق بعد (يوم)' | t }}</label>
              <input id="defaultDueDays" class="input text-left" dir="ltr" inputmode="numeric" formControlName="defaultDueDays" />
            </div>
          </div>
        </section>

        <section class="card" formGroupName="payment">
          <h2 class="card-title">{{ 'طرق الدفع (تظهر أسفل الفاتورة)' | t }}</h2>
          <div class="grid gap-5">
            <fieldset class="rounded-xl border border-slate-200 p-4" formGroupName="instapay">
              <label class="check font-semibold text-navy"><input type="checkbox" formControlName="enabled" /> InstaPay</label>
              <div class="mt-3 grid gap-3 sm:grid-cols-2">
                <div><label class="field-label" for="ipPhone">{{ 'الرقم' | t }}</label><input id="ipPhone" class="input text-left" dir="ltr" formControlName="phone" /></div>
                <div><label class="field-label" for="ipHandle">{{ 'عنوان الدفع (IPA)' | t }}</label><input id="ipHandle" class="input text-left" dir="ltr" formControlName="handle" /></div>
              </div>
            </fieldset>
            <fieldset class="rounded-xl border border-slate-200 p-4" formGroupName="bank">
              <label class="check font-semibold text-navy"><input type="checkbox" formControlName="enabled" /> {{ 'تحويل بنكي' | t }}</label>
              <div class="mt-3 grid gap-3 sm:grid-cols-2">
                <div><label class="field-label" for="bankName">{{ 'اسم البنك' | t }}</label><input id="bankName" class="input text-left" dir="ltr" formControlName="bankName" /></div>
                <div><label class="field-label" for="bankHolder">{{ 'اسم صاحب الحساب' | t }}</label><input id="bankHolder" class="input text-left" dir="ltr" formControlName="holder" /></div>
                <div><label class="field-label" for="bankAcc">{{ 'رقم الحساب' | t }}</label><input id="bankAcc" class="input text-left" dir="ltr" formControlName="accountNumber" /></div>
                <div><label class="field-label" for="bankIban">IBAN</label><input id="bankIban" class="input text-left" dir="ltr" formControlName="iban" /></div>
              </div>
            </fieldset>
            <fieldset class="rounded-xl border border-slate-200 p-4" formGroupName="wallet">
              <label class="check font-semibold text-navy"><input type="checkbox" formControlName="enabled" /> {{ 'فودافون كاش / محفظة إلكترونية' | t }}</label>
              <div class="mt-3 grid gap-3 sm:grid-cols-3">
                <div><label class="field-label" for="walletLabel">{{ 'الاسم (إنجليزي)' | t }}</label><input id="walletLabel" class="input text-left" dir="ltr" formControlName="label" /></div>
                <div><label class="field-label" for="walletLabelAr">{{ 'الاسم (عربي)' | t }}</label><input id="walletLabelAr" class="input" dir="rtl" formControlName="labelAr" /></div>
                <div><label class="field-label" for="walletNumber">{{ 'الرقم' | t }}</label><input id="walletNumber" class="input text-left" dir="ltr" formControlName="number" /></div>
              </div>
            </fieldset>
            <fieldset class="rounded-xl border border-slate-200 p-4" formGroupName="cash">
              <label class="check font-semibold text-navy"><input type="checkbox" formControlName="enabled" /> {{ 'كاش في المكتب' | t }}</label>
              <div class="mt-3 grid gap-3 sm:grid-cols-2">
                <div><label class="field-label" for="cashNote">{{ 'ملاحظة (إنجليزي)' | t }}</label><input id="cashNote" class="input text-left" dir="ltr" formControlName="note" /></div>
                <div><label class="field-label" for="cashNoteAr">{{ 'ملاحظة (عربي)' | t }}</label><input id="cashNoteAr" class="input" dir="rtl" formControlName="noteAr" /></div>
              </div>
            </fieldset>
          </div>
        </section>

        <section class="card" id="services">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="card-title mb-1">{{ 'قائمة الخدمات الجاهزة' | t }}</h2>
              <p class="text-sm text-slate-500">{{ 'تظهر في الدروب داون عند إضافة بند. الاسم والوصف يُطبعوا في الفاتورة. السعر الافتراضي اختياري.' | t }}</p>
            </div>
            <button type="button" class="btn btn-ghost text-sm" (click)="resetServices()">{{ 'استرجاع القائمة الافتراضية' | t }}</button>
          </div>
          <div class="divide-y divide-slate-100" formArrayName="servicesCatalog">
            @for (g of services.controls; track g.controls.id.value; let i = $index) {
              <div class="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]" [formGroupName]="i">
                <input class="input text-left font-semibold" dir="auto" formControlName="title" placeholder="Service name" [attr.aria-label]="'اسم الخدمة {n}' | t: { n: i + 1 }" />
                <input class="input text-left text-sm" dir="auto" formControlName="description" placeholder="Short description" [attr.aria-label]="'وصف الخدمة {n}' | t: { n: i + 1 }" />
                <input class="input font-semibold" dir="rtl" formControlName="titleAr" [placeholder]="'اسم الخدمة بالعربي' | t" [attr.aria-label]="'اسم الخدمة بالعربي {n}' | t: { n: i + 1 }" />
                <input class="input text-sm" dir="rtl" formControlName="descriptionAr" [placeholder]="'الوصف بالعربي' | t" [attr.aria-label]="'وصف الخدمة بالعربي {n}' | t: { n: i + 1 }" />
                <div class="flex items-center gap-2 sm:col-span-2">
                  <select class="input min-w-0 flex-1 px-2 text-sm" formControlName="icon" [attr.aria-label]="'أيقونة الخدمة {n}' | t: { n: i + 1 }">
                    @for (ic of iconOptions; track ic.key) {
                      <option [value]="ic.key">{{ ic.label | t }}</option>
                    }
                  </select>
                  <input class="input w-32 text-left" dir="ltr" inputmode="decimal" formControlName="unitPrice" [placeholder]="'السعر' | t" [attr.aria-label]="'سعر الخدمة {n}' | t: { n: i + 1 }" />
                  <button type="button" class="btn-icon text-slate-400 hover:text-red-700" (click)="removeService(i)" [attr.aria-label]="'حذف الخدمة {n}' | t: { n: i + 1 }">
                    <app-icon name="trash" [size]="18" />
                  </button>
                </div>
              </div>
            }
          </div>
          <button type="button" class="btn btn-secondary mt-3" (click)="addService()"><app-icon name="plus" [size]="18" /> {{ 'إضافة خدمة' | t }}</button>
        </section>

        <div class="flex justify-end">
          <button type="submit" class="btn btn-primary" [disabled]="saving()"><app-icon name="save" [size]="18" /> {{ 'حفظ الإعدادات' | t }}</button>
        </div>

        <section class="card scroll-mt-6" id="backup">
          <h2 class="card-title">{{ 'النسخ الاحتياطي والاستعادة' | t }}</h2>
          <p class="text-sm leading-6 text-slate-600">
            {{ 'كل البيانات محفوظة على هذا الجهاز. النسخة الاحتياطية ملف واحد (JSON) فيه إعدادات الشركة وكل الفواتير وعروض الأسعار وأرقامها.' | t }}
            {{ 'احفظه على Google Drive أو فلاشة، واستخدمه لنقل البيانات لجهاز آخر.' | t }}
          </p>
          <div class="mt-4 flex flex-wrap gap-2">
            <button type="button" class="btn btn-primary" (click)="exportBackup()" [disabled]="working()">
              <app-icon name="download" [size]="18" /> {{ 'تنزيل نسخة احتياطية' | t }}
            </button>
            <label class="btn btn-secondary cursor-pointer" [class.pointer-events-none]="working()">
              <app-icon name="upload" [size]="18" /> {{ 'استيراد نسخة احتياطية' | t }}
              <input type="file" class="sr-only" accept="application/json,.json" (change)="onBackupFile($event)" />
            </label>
          </div>

          @if (pending(); as p) {
            <div class="mt-5 rounded-xl border border-royal/30 bg-royal/5 p-4">
              <p class="font-bold text-navy">{{ 'محتوى الملف' | t }}</p>
              <p class="mt-1 text-sm text-slate-700">
                {{ '{i} فاتورة · {q} عرض سعر' | t: { i: p.data.invoices.length, q: p.data.quotations.length } }}
                @if (p.exportedAt) { — {{ 'تاريخ النسخة:' | t }} {{ p.exportedAt | arDate }} }
              </p>
              <fieldset class="mt-3 grid gap-2 text-sm">
                <legend class="sr-only">{{ 'طريقة الاستيراد' | t }}</legend>
                <label class="check"><input type="radio" name="mode" [checked]="mode() === 'merge'" (change)="mode.set('merge')" />
                  {{ 'دمج: إضافة المستندات غير الموجودة فقط، مع الإبقاء على بياناتك الحالية وإعداداتك' | t }}</label>
                <label class="check"><input type="radio" name="mode" [checked]="mode() === 'replace'" (change)="mode.set('replace')" />
                  {{ 'استبدال كامل: مسح البيانات الحالية واستعادة النسخة كما هي (يتم تنزيل نسخة من بياناتك الحالية أولاً)' | t }}</label>
              </fieldset>
              <div class="mt-4 flex flex-wrap gap-2">
                <button type="button" class="btn btn-primary" (click)="runImport()" [disabled]="working()">{{ 'استيراد' | t }}</button>
                <button type="button" class="btn btn-ghost" (click)="pending.set(null)">{{ 'إلغاء' | t }}</button>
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
  protected readonly iconOptions = SERVICE_ICONS;
  protected readonly logoSlots = [
    { key: 'logo' as const, label: 'الشعار (التطبيق ورأس الفاتورة)', dark: false },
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
    defaultNotesAr: new FormControl('', { nonNullable: true }),
    defaultQuotationTerms: new FormControl('', { nonNullable: true }),
    defaultQuotationValidity: new FormControl('', { nonNullable: true }),
    footerNote: new FormControl('', { nonNullable: true }),
    website: new FormControl('', { nonNullable: true }),
    wordmarkMain: new FormControl('', { nonNullable: true }),
    wordmarkAccent: new FormControl('', { nonNullable: true }),
    wordmarkSub: new FormControl('', { nonNullable: true }),
    tagline: new FormControl('', { nonNullable: true }),
    taglineAr: new FormControl('', { nonNullable: true }),
    servicesLine: new FormControl('', { nonNullable: true }),
    servicesLineAr: new FormControl('', { nonNullable: true }),
    defaultTaxEnabled: new FormControl(true, { nonNullable: true }),
    defaultTaxRate: new FormControl('14', { nonNullable: true }),
    defaultDueDays: new FormControl('7', { nonNullable: true }),
    payment: new FormGroup({
      instapay: new FormGroup({
        enabled: new FormControl(true, { nonNullable: true }),
        phone: new FormControl('', { nonNullable: true }),
        handle: new FormControl('', { nonNullable: true }),
      }),
      wallet: new FormGroup({
        enabled: new FormControl(false, { nonNullable: true }),
        label: new FormControl('', { nonNullable: true }),
        labelAr: new FormControl('', { nonNullable: true }),
        number: new FormControl('', { nonNullable: true }),
      }),
      bank: new FormGroup({
        enabled: new FormControl(true, { nonNullable: true }),
        bankName: new FormControl('', { nonNullable: true }),
        holder: new FormControl('', { nonNullable: true }),
        accountNumber: new FormControl('', { nonNullable: true }),
        iban: new FormControl('', { nonNullable: true }),
      }),
      cash: new FormGroup({
        enabled: new FormControl(false, { nonNullable: true }),
        note: new FormControl('', { nonNullable: true }),
        noteAr: new FormControl('', { nonNullable: true }),
      }),
    }),
    servicesCatalog: new FormArray<ServiceGroup>([]),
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
      defaultNotesAr: s.defaultNotesAr,
      defaultQuotationTerms: s.defaultQuotationTerms,
      defaultQuotationValidity: s.defaultQuotationValidity,
      footerNote: s.footerNote,
      website: s.website,
      wordmarkMain: s.wordmarkMain,
      wordmarkAccent: s.wordmarkAccent,
      wordmarkSub: s.wordmarkSub,
      tagline: s.tagline,
      taglineAr: s.taglineAr,
      servicesLine: s.servicesLine,
      servicesLineAr: s.servicesLineAr,
      defaultTaxEnabled: s.defaultTaxEnabled,
      defaultTaxRate: String(s.defaultTaxRate),
      defaultDueDays: String(s.defaultDueDays),
      payment: s.payment,
      signature: s.signature,
    });
    this.logo.set(s.logo);
    this.logoOnDark.set(s.logoOnDark);
    this.setServices(s.servicesCatalog);
  }

  protected get services(): FormArray<ServiceGroup> {
    return this.form.controls.servicesCatalog;
  }

  private setServices(list: CatalogService[]): void {
    this.services.clear({ emitEvent: false });
    for (const x of list) this.services.push(serviceGroup(x), { emitEvent: false });
  }

  protected addService(): void {
    this.services.push(serviceGroup({ id: createId(), title: '', description: '', titleAr: '', descriptionAr: '', icon: 'sparkles', unitPrice: 0 }));
    this.form.markAsDirty();
  }

  protected removeService(i: number): void {
    this.services.removeAt(i);
    this.form.markAsDirty();
  }

  protected async resetServices(): Promise<void> {
    const ok = await this.ui.confirm({
      title: 'استرجاع القائمة الافتراضية؟',
      message: 'هتتمسح قائمة الخدمات الحالية وترجع القائمة الأصلية (بدون أسعار). الفواتير القديمة مش هتتأثر.',
      confirmText: 'استرجاع',
    });
    if (!ok) return;
    this.setServices(DEFAULT_SERVICES);
    this.form.markAsDirty();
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
      await this.settingsService.save({
        ...trimmed,
        defaultTaxRate: toNumber(v.defaultTaxRate),
        defaultDueDays: Math.max(0, Math.round(toNumber(v.defaultDueDays))),
        servicesCatalog: v.servicesCatalog
          .filter((x) => x.title.trim() || x.titleAr.trim())
          .map((x) => ({
            id: x.id,
            title: x.title.trim() || x.titleAr.trim(),
            description: x.description.trim(),
            titleAr: x.titleAr.trim(),
            descriptionAr: x.descriptionAr.trim(),
            icon: x.icon, unitPrice: toNumber(x.unitPrice) })),
        logo: this.logo(),
        logoOnDark: this.logoOnDark(),
      });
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
