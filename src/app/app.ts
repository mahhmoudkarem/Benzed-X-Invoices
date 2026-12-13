import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, map } from 'rxjs';
import { CompanySettingsService } from './core/services/company-settings.service';
import { IndexedDbService } from './core/services/indexed-db.service';
import { UiService } from './core/services/ui.service';
import { IconComponent } from './shared/components/icon.component';
import { ConfirmDialogComponent, PdfPreviewComponent, ToastsComponent } from './shared/components/overlays';

interface NavItem {
  label: string;
  link: string;
  icon: string;
  /** URL prefix that marks the item as active. */
  match: string;
}

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, IconComponent, ConfirmDialogComponent, ToastsComponent, PdfPreviewComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(window:online)': 'online.set(true)',
    '(window:offline)': 'online.set(false)',
  },
  template: `
    @if (idb.fatalError(); as message) {
      <div class="sticky top-0 z-[70] flex items-center gap-3 bg-red-700 px-4 py-3 text-white" role="alert">
        <app-icon name="alert" />
        <span class="flex-1">{{ message }}</span>
        <button type="button" class="rounded-lg bg-white/15 px-3 py-1.5 font-semibold" (click)="reload()">إعادة التحميل</button>
      </div>
    }

    <!-- Mobile / tablet top bar -->
    <header class="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur lg:hidden">
      <a routerLink="/" class="flex min-w-0 flex-1 items-center gap-3">
        @if (settings()?.logo) {
          <img [src]="settings()!.logo" alt="Benzed X" class="h-10 w-auto object-contain" />
        }
        <span class="truncate text-sm font-bold text-navy">Benzed X — الفواتير</span>
      </a>
      <button type="button" class="btn-icon" (click)="menuOpen.set(true)" aria-label="فتح القائمة" [attr.aria-expanded]="menuOpen()">
        <app-icon name="menu" [size]="24" />
      </button>
    </header>

    @if (menuOpen()) {
      <div class="fixed inset-0 z-40 bg-navy/40 lg:hidden" (click)="menuOpen.set(false)"></div>
    }

    <aside
      class="fixed inset-y-0 start-0 z-50 flex w-72 flex-col border-e border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0"
      [class.translate-x-full]="!menuOpen()"
      aria-label="القائمة الرئيسية"
    >
      <div class="flex items-start justify-between p-5 pb-3">
        <a routerLink="/" class="flex w-full flex-col items-center rounded-2xl border border-slate-100 bg-white px-4 py-4 shadow-sm">
          @if (settings()?.logo) {
            <img [src]="settings()!.logo" alt="شعار Benzed X" class="h-20 w-auto max-w-full object-contain" />
          }
          <span class="mt-2 text-center text-xs font-semibold leading-5 text-slate-500" dir="auto">
            {{ settings()?.nameEn || 'Benzed X Marketing' }}
          </span>
        </a>
        <button type="button" class="btn-icon -me-2 ms-1 lg:hidden" (click)="menuOpen.set(false)" aria-label="إغلاق القائمة">
          <app-icon name="close" />
        </button>
      </div>

      <nav class="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        @for (item of nav; track item.link) {
          <a
            [routerLink]="item.link"
            class="nav-link"
            [class.nav-link-active]="isActive(item)"
            [attr.aria-current]="isActive(item) ? 'page' : null"
          >
            <app-icon [name]="item.icon" [size]="20" />
            <span>{{ item.label }}</span>
          </a>
        }
      </nav>

      <div class="border-t border-slate-100 px-5 py-4 text-xs text-slate-500">
        <p class="flex items-center gap-2">
          <app-icon [name]="online() ? 'online' : 'offline'" [size]="16" [class]="online() ? 'text-emerald-600' : 'text-amber-600'" />
          {{ online() ? 'متصل — التطبيق يعمل أيضاً بدون إنترنت' : 'بدون إنترنت — كل الوظائف متاحة' }}
        </p>
        <p class="mt-1">البيانات محفوظة على هذا الجهاز</p>
      </div>
    </aside>

    <main class="min-h-screen lg:ps-72">
      <div class="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
        <router-outlet />
      </div>
    </main>

    <app-pdf-preview />
    <app-confirm-dialog />
    <app-toasts />
  `,
})
export class App {
  protected readonly idb = inject(IndexedDbService);
  protected readonly settings = inject(CompanySettingsService).settings;
  private readonly router = inject(Router);
  private readonly ui = inject(UiService);
  private readonly swUpdate = inject(SwUpdate);

  protected readonly menuOpen = signal(false);
  protected readonly online = signal(typeof navigator === 'undefined' ? true : navigator.onLine);

  protected readonly nav: NavItem[] = [
    { label: 'الرئيسية', link: '/', icon: 'home', match: '/' },
    { label: 'إنشاء فاتورة', link: '/invoices/new', icon: 'invoice', match: '/invoices' },
    { label: 'إنشاء عرض سعر', link: '/quotations/new', icon: 'quote', match: '/quotations' },
    { label: 'سجل المستندات', link: '/history', icon: 'history', match: '/history' },
    { label: 'إعدادات الشركة', link: '/settings', icon: 'settings', match: '/settings' },
  ];

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  constructor() {
    this.router.events
      .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed(inject(DestroyRef)))
      .subscribe(() => this.menuOpen.set(false));

    if (this.swUpdate.isEnabled) {
      this.swUpdate.versionUpdates
        .pipe(filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'), takeUntilDestroyed())
        .subscribe(() =>
          this.ui.toast('يتوفر تحديث جديد للتطبيق', 'info', { label: 'تحديث الآن', run: () => this.reload() }, 0),
        );
      this.swUpdate.unrecoverable.pipe(takeUntilDestroyed()).subscribe(() => this.reload());
    }
  }

  protected isActive(item: NavItem): boolean {
    const path = (this.url() ?? '/').split(/[?#]/)[0];
    return item.match === '/' ? path === '/' : path.startsWith(item.match);
  }

  protected reload(): void {
    document.location.reload();
  }
}
