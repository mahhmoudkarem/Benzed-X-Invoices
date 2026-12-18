import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DocumentType } from '../../core/models/document.models';
import { DOCUMENT_TYPES, DOCUMENT_TYPE_LIST } from '../../core/models/document-types';
import { IconComponent } from './icon.component';
import { TPipe } from '../../core/i18n/t.pipe';

/**
 * "Create a new document from this one": opens a new quotation / invoice / statement
 * pre-filled from a saved document. The original stays unchanged in the history.
 */
@Component({
  selector: 'app-copy-actions',
  imports: [RouterLink, IconComponent, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="text-sm font-bold text-navy">{{ 'إنشاء مستند جديد من هذا' | t }}</p>
    <p class="mt-0.5 text-xs leading-5 text-slate-500">{{ 'ينسخ العميل والبنود برقم جديد، ويبقى الأصل كما هو في السجل.' | t }}</p>
    <div class="mt-3 grid gap-2" [class]="compact() ? 'grid-cols-1' : 'sm:grid-cols-2'">
      @for (t of types; track t) {
        <a
          class="btn btn-secondary w-full text-sm"
          [routerLink]="[meta[t].route, 'new']"
          [queryParams]="{ from: sourceType() + ':' + sourceId() }"
        >
          <app-icon name="plus" [size]="16" /> {{ meta[t].newLabelAr | t }}
        </a>
      }
    </div>
  `,
})
export class CopyActionsComponent {
  readonly sourceType = input.required<DocumentType>();
  readonly sourceId = input.required<string>();
  readonly compact = input(false);
  protected readonly types = DOCUMENT_TYPE_LIST;
  protected readonly meta = DOCUMENT_TYPES;
}
