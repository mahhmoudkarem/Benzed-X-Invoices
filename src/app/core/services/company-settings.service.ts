import { Injectable, inject, signal } from '@angular/core';
import { CompanySettings, CompanySnapshot, PaymentSettings } from '../models/document.models';
import { DEFAULT_SERVICES } from '../models/default-services';
import { IndexedDbService } from './indexed-db.service';
import { blobToDataUrl, normalizeImageToPng } from '../../shared/utilities/file.utils';

/** Official Benzed X logos shipped with the app (cached by the service worker). */
export const DEFAULT_LOGO_URL = '/brand/logo.png';
/** White version for the navy PDF header. */
export const DEFAULT_LOGO_ON_DARK_URL = '/brand/logo-on-dark.png';

@Injectable({ providedIn: 'root' })
export class CompanySettingsService {
  private readonly idb = inject(IndexedDbService);

  readonly settings = signal<CompanySettings | null>(null);

  /** Loads settings, creating the first record from the company's own invoice details and official logos. */
  async load(): Promise<CompanySettings> {
    const db = await this.idb.db();
    let settings = await db.get('companySettings', 'company');
    if (!settings) {
      settings = this.defaults(await this.loadDefaultLogo(), await this.loadDefaultLogo(DEFAULT_LOGO_ON_DARK_URL));
      await db.put('companySettings', settings);
    } else {
      settings = this.withDefaults(settings);
    }
    this.settings.set(settings);
    return settings;
  }

  async save(changes: Partial<Omit<CompanySettings, 'id'>>): Promise<CompanySettings> {
    const current = this.settings() ?? (await this.load());
    const next: CompanySettings = {
      ...current,
      ...changes,
      signature: { ...current.signature, ...(changes.signature ?? {}) },
      id: 'company',
      currency: 'EGP',
      updatedAt: new Date().toISOString(),
    };
    const db = await this.idb.db();
    await db.put('companySettings', next);
    this.settings.set(next);
    return next;
  }

  /** Deep copy of the current company data to freeze inside a new document. */
  snapshot(): CompanySnapshot {
    const s = this.settings();
    if (!s) throw new Error('Company settings not loaded');
    return {
      nameEn: s.nameEn,
      nameAr: s.nameAr,
      address: s.address,
      phone: s.phone,
      email: s.email,
      taxNumber: s.taxNumber,
      commercialRegNumber: s.commercialRegNumber,
      additionalInfo: s.additionalInfo,
      logo: s.logo,
      logoOnDark: s.logoOnDark,
      footerNote: s.footerNote,
      website: s.website,
      wordmarkMain: s.wordmarkMain,
      wordmarkAccent: s.wordmarkAccent,
      wordmarkSub: s.wordmarkSub,
      tagline: s.tagline,
      taglineAr: s.taglineAr,
      servicesLine: s.servicesLine,
      servicesLineAr: s.servicesLineAr,
      payment: structuredClone(s.payment),
      signature: { ...s.signature },
      capturedAt: new Date().toISOString(),
    };
  }

  /** Converts an uploaded file to a proportional PNG data URL. */
  async prepareLogo(file: File): Promise<string> {
    if (!/^image\/(png|jpe?g|webp|svg\+xml|gif)$/.test(file.type)) {
      throw new Error('صيغة الملف غير مدعومة. استخدم PNG أو JPG أو SVG أو WebP.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('حجم الشعار أكبر من 5 ميجابايت.');
    }
    const dataUrl = await blobToDataUrl(file);
    return normalizeImageToPng(dataUrl);
  }

  async loadDefaultLogo(url = DEFAULT_LOGO_URL): Promise<string> {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      return await blobToDataUrl(await res.blob());
    } catch {
      return '';
    }
  }

  defaults(logo: string, logoOnDark = ''): CompanySettings {
    return {
      id: 'company',
      nameEn: 'Benzed X Marketing',
      nameAr: 'بنزيد إكس ماركتنج',
      address: '',
      phone: '01011287641',
      email: 'benzedx@outlook.com',
      taxNumber: '101-458-495',
      commercialRegNumber: '',
      additionalInfo: '',
      logo,
      logoOnDark,
      footerNote: 'Thank you for your business!',
      website: '',
      wordmarkMain: 'BENZED',
      wordmarkAccent: 'X',
      wordmarkSub: 'Marketing',
      tagline: 'Digital Marketing Agency',
      taglineAr: 'وكالة تسويق رقمي',
      servicesLine: 'Strategy • Content • Media Buying • Growth',
      servicesLineAr: 'استراتيجية • محتوى • ميديا باينج • نمو',
      defaultNotesAr: 'جميع الأسعار بالجنيه المصري.',
      payment: defaultPayment(),
      servicesCatalog: DEFAULT_SERVICES.map((x) => ({ ...x })),
      defaultTaxEnabled: true,
      defaultTaxRate: 14,
      defaultDueDays: 7,
      currency: 'EGP',
      defaultNotes: 'All prices are in Egyptian Pounds (EGP).',
      defaultQuotationTerms: '',
      defaultQuotationValidity: '',
      signature: {
        enabled: false,
        showSignatoryName: false,
        signatoryName: '',
        signatoryTitle: '',
        showCompanyStamp: false,
        showCustomerSignature: true,
      },
      updatedAt: new Date().toISOString(),
    };
  }

  /** Fills fields added in later versions so old records stay valid. */
  withDefaults(s: Partial<CompanySettings>): CompanySettings {
    const base = this.defaults(s.logo ?? '', s.logoOnDark ?? '');
    const p = s.payment;
    return {
      ...base,
      ...s,
      payment: {
        instapay: { ...base.payment.instapay, ...(p?.instapay ?? {}) },
        // Vodafone Cash and cash-at-office were added later: switch them on for settings saved before that.
        wallet: p?.wallet && 'labelAr' in p.wallet ? { ...base.payment.wallet, ...p.wallet } : base.payment.wallet,
        bank: { ...base.payment.bank, ...(p?.bank ?? {}) },
        cash: p?.cash && 'noteAr' in p.cash ? { ...base.payment.cash, ...p.cash } : base.payment.cash,
      },
      // Older saved lists have no Arabic names: take them from the default list (same id).
      servicesCatalog: (Array.isArray(s.servicesCatalog) ? s.servicesCatalog : base.servicesCatalog).map((x) => {
        const d = DEFAULT_SERVICES.find((ds) => ds.id === x.id);
        return { ...x, titleAr: x.titleAr ?? d?.titleAr ?? '', descriptionAr: x.descriptionAr ?? d?.descriptionAr ?? '' };
      }),
      signature: { ...base.signature, ...(s.signature ?? {}) },
      id: 'company',
      currency: 'EGP',
    };
  }
}

/** Payment details supplied by the owner. */
export function defaultPayment(): PaymentSettings {
  return {
    instapay: { enabled: true, phone: '01011287641', handle: 'mohamedemad1611' },
    wallet: { enabled: true, label: 'Vodafone Cash', labelAr: 'فودافون كاش', number: '01011287641' },
    bank: {
      enabled: true,
      bankName: 'Mashreq Bank',
      holder: 'Mohamed Sayed Mohamed Abdo Taha',
      accountNumber: '059102033892',
      iban: 'EG500046010200000059102033892',
    },
    cash: { enabled: true, note: 'At our office', noteAr: 'في المكتب' },
  };
}
