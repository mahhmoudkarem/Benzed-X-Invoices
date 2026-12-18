import { Injectable, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18nService } from './i18n.service';

/** Route titles are written in Arabic ("الرئيسية | Benzed X"); the part before "|" is translated. */
@Injectable({ providedIn: 'root' })
export class I18nTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly i18n = inject(I18nService);
  private raw = '';

  constructor() {
    super();
    effect(() => {
      this.i18n.lang();
      this.apply();
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.raw = this.buildTitle(snapshot) ?? '';
    this.apply();
  }

  private apply(): void {
    if (!this.raw) return;
    const [page, ...rest] = this.raw.split(' | ');
    this.title.setTitle([this.i18n.t(page), ...rest].join(' | '));
  }
}
