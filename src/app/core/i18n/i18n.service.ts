import { Injectable, computed, effect, signal } from '@angular/core';
import { EN, EN_PATTERNS } from './en';

export type Lang = 'ar' | 'en';
const STORAGE_KEY = 'bzx-lang';

function readStored(): Lang {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'en' ? 'en' : 'ar';
  } catch {
    return 'ar';
  }
}

/**
 * Interface language (Arabic / English). Arabic text is the key; English comes from `EN`.
 * Placeholders use {name}: t('تم حفظ {doc}', { doc: 'INV-1' }).
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<Lang>(readStored());
  readonly dir = computed(() => (this.lang() === 'ar' ? 'rtl' : 'ltr'));
  readonly isAr = computed(() => this.lang() === 'ar');

  constructor() {
    effect(() => {
      const lang = this.lang();
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      try {
        localStorage.setItem(STORAGE_KEY, lang);
      } catch {
        /* private mode */
      }
    });
  }

  set(lang: Lang): void {
    this.lang.set(lang);
  }

  toggle(): void {
    this.lang.update((l) => (l === 'ar' ? 'en' : 'ar'));
  }

  t(key: string, params?: Record<string, string | number>): string {
    let text = this.lang() === 'en' ? this.toEnglish(key) : key;
    if (params) for (const [k, v] of Object.entries(params)) text = text.split(`{${k}}`).join(String(v));
    return text;
  }

  private toEnglish(key: string): string {
    if (!key) return key;
    const hit = EN[key];
    if (hit !== undefined) return hit;
    for (const [re, fn] of EN_PATTERNS) {
      const m = key.match(re);
      if (m) return fn(m, (k) => this.toEnglish(k));
    }
    return key;
  }
}
