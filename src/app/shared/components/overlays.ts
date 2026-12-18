import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { UiService } from '../../core/services/ui.service';
import { DocumentActionsService } from '../../core/services/document-actions.service';
import { IconComponent } from './icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

@Component({
  selector: 'app-confirm-dialog',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (ui.confirmState(); as c) {
      <div class="fixed inset-0 z-50 flex items-center justify-center bg-navy/40 p-4" (click)="ui.resolveConfirm(false)">
        <div
          class="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          role="alertdialog"
          aria-modal="true"
          [attr.aria-label]="c.title | t"
          (click)="$event.stopPropagation()"
          (keydown.escape)="ui.resolveConfirm(false)"
        >
          <div class="flex items-start gap-3">
            <span
              class="mt-0.5 flex h-10 w-10 items-center justify-center rounded-full"
              [class]="c.danger ? 'bg-red-50 text-red-700' : 'bg-royal/10 text-royal'"
            >
              <app-icon [name]="c.danger ? 'alert' : 'check'" />
            </span>
            <div class="min-w-0 flex-1">
              <h2 class="text-lg font-bold text-navy">{{ c.title | t }}</h2>
              <p class="mt-1 whitespace-pre-line text-[15px] leading-7 text-slate-600">{{ c.message | t }}</p>
            </div>
          </div>
          <div class="mt-6 flex flex-wrap justify-end gap-2">
            <button type="button" class="btn btn-secondary" (click)="ui.resolveConfirm(false)">
              {{ (c.cancelText ?? 'إلغاء') | t }}
            </button>
            <button
              type="button"
              class="btn"
              [class]="c.danger ? 'btn-danger' : 'btn-primary'"
              (click)="ui.resolveConfirm(true)"
              autofocus
            >
              {{ (c.confirmText ?? 'تأكيد') | t }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialogComponent {
  protected readonly ui = inject(UiService);
}

@Component({
  selector: 'app-toasts',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pointer-events-none fixed inset-x-0 bottom-4 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
      @for (t of ui.toasts(); track t.id) {
        <div
          class="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl px-4 py-3 text-[15px] shadow-lg"
          [class]="
            t.kind === 'error' ? 'bg-red-700 text-white' : t.kind === 'info' ? 'bg-white text-navy ring-1 ring-slate-200' : 'bg-navy text-white'
          "
          role="status"
        >
          <app-icon [name]="t.kind === 'error' ? 'alert' : 'check'" [size]="18" />
          <span class="flex-1">{{ t.message | t }}</span>
          @if (t.action; as a) {
            <button type="button" class="rounded-lg bg-white/15 px-3 py-1.5 font-semibold hover:bg-white/25" (click)="a.run(); ui.dismiss(t.id)">
              {{ a.label | t }}
            </button>
          }
          <button type="button" class="opacity-70 hover:opacity-100" (click)="ui.dismiss(t.id)" [attr.aria-label]="'إغلاق' | t">
            <app-icon name="close" [size]="16" />
          </button>
        </div>
      }
    </div>
  `,
})
export class ToastsComponent {
  protected readonly ui = inject(UiService);
}

@Component({
  selector: 'app-pdf-preview',
  imports: [IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (actions.preview(); as p) {
      <div class="fixed inset-0 z-50 flex flex-col bg-navy/60 p-0 sm:p-6" (keydown.escape)="actions.closePreview()">
        <div class="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl">
          <div class="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
            <h2 class="flex-1 text-base font-bold text-navy">{{ 'معاينة' | t }} {{ p.title }}</h2>
            <button type="button" class="btn btn-primary" (click)="actions.downloadPreview()">
              <app-icon name="download" [size]="18" /> {{ 'تحميل PDF' | t }}
            </button>
            <button type="button" class="btn btn-secondary" (click)="actions.downloadPreview('png')">
              <app-icon name="image" [size]="18" /> {{ 'تحميل PNG' | t }}
            </button>
            <a class="btn btn-secondary" [href]="p.url" target="_blank" rel="noopener">
              <app-icon name="external" [size]="18" /> {{ 'فتح في نافذة' | t }}
            </a>
            <button type="button" class="btn btn-ghost" (click)="actions.closePreview()" [attr.aria-label]="'إغلاق المعاينة' | t">
              <app-icon name="close" />
            </button>
          </div>
          <iframe class="min-h-0 w-full flex-1 bg-slate-100" [src]="safeUrl()" [attr.title]="'معاينة المستند' | t"></iframe>
          <p class="border-t border-slate-200 px-4 py-2 text-center text-xs text-slate-500 sm:hidden">
            {{ 'إن لم تظهر المعاينة على الموبايل استخدم «فتح في نافذة» أو «تحميل PDF».' | t }}
          </p>
        </div>
      </div>
    }
  `,
})
export class PdfPreviewComponent {
  protected readonly actions = inject(DocumentActionsService);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly safeUrl = computed(() => {
    const p = this.actions.preview();
    return p ? this.sanitizer.bypassSecurityTrustResourceUrl(p.url) : null;
  });
}
