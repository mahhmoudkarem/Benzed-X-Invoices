import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { CompanySettingsService } from '../../core/services/company-settings.service';
import { I18nService } from '../../core/i18n/i18n.service';
import { TPipe } from '../../core/i18n/t.pipe';
import { IconComponent } from '../../shared/components/icon.component';

@Component({
  selector: 'app-login',
  imports: [TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen items-center justify-center bg-mist px-4 py-10">
      <button type="button" class="btn btn-ghost absolute end-4 top-4 text-sm" (click)="i18n.toggle()">
        {{ i18n.isAr() ? 'English' : 'العربية' }}
      </button>
      <form class="card w-full max-w-sm" (submit)="$event.preventDefault(); submit()" novalidate>
        <div class="mb-6 flex flex-col items-center text-center">
          @if (settings()?.logo) {
            <img [src]="settings()!.logo" alt="Benzed X" class="h-16 w-auto object-contain" />
          }
          <p class="mt-3 text-2xl font-bold text-navy" dir="ltr">
            {{ settings()?.wordmarkMain || 'BENZED' }} <span class="text-royal">{{ settings()?.wordmarkAccent ?? 'X' }}</span>
          </p>
          <p class="text-sm text-slate-500">{{ 'تسجيل الدخول لنظام الفواتير' | t }}</p>
        </div>

        <label class="field-label" for="email">{{ 'البريد الإلكتروني' | t }}</label>
        <input id="email" type="email" class="input text-left" dir="ltr" autocomplete="username" [value]="email()" (input)="email.set($any($event.target).value)" />

        <label class="field-label mt-4" for="password">{{ 'كلمة المرور' | t }}</label>
        <div class="relative">
          <input
            id="password"
            [type]="show() ? 'text' : 'password'"
            class="input pe-11 text-left"
            dir="ltr"
            autocomplete="current-password"
            [value]="password()"
            (input)="password.set($any($event.target).value)"
          />
          <button type="button" class="btn-icon absolute inset-y-0.5 end-0.5 h-10 w-10" (click)="show.set(!show())" [attr.aria-label]="(show() ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور') | t">
            <app-icon name="eye" [size]="18" />
          </button>
        </div>

        <label class="check mt-4"><input type="checkbox" [checked]="remember()" (change)="remember.set($any($event.target).checked)" /> {{ 'تذكرني على هذا الجهاز' | t }}</label>

        @if (error()) {
          <p class="field-error mt-3" role="alert">{{ error() }}</p>
        }
        <button type="submit" class="btn btn-primary mt-5 w-full" [disabled]="busy()">{{ (busy() ? 'جاري التحقق…' : 'دخول') | t }}</button>
      </form>
    </div>
  `,
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18nService);
  protected readonly settings = inject(CompanySettingsService).settings;

  /** Page to return to after login (query param). */
  readonly next = input<string>();

  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly remember = signal(true);
  protected readonly show = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  protected async submit(): Promise<void> {
    this.error.set('');
    if (!this.email().trim() || !this.password()) {
      this.error.set(this.i18n.t('اكتب البريد الإلكتروني وكلمة المرور.'));
      return;
    }
    this.busy.set(true);
    try {
      const result = await this.auth.login(this.email(), this.password(), this.remember());
      if (result === 'ok') {
        const next = this.next();
        void this.router.navigateByUrl(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
      } else if (result === 'locked') {
        this.error.set(this.i18n.t('محاولات كثيرة. انتظر {s} ثانية ثم حاول مرة أخرى.', { s: this.auth.lockSeconds() }));
      } else {
        this.error.set(this.i18n.t('البريد الإلكتروني أو كلمة المرور غير صحيحة.'));
      }
    } finally {
      this.busy.set(false);
      this.password.set(this.password());
    }
  }
}
