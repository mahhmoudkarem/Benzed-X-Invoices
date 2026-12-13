import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';

/** INVOICE: create (/new) and edit (/:id) share the reusable document editor. */
export const INVOICE_ROUTES: Routes = [
  {
    path: 'new',
    title: 'فاتورة جديدة | Benzed X',
    data: { type: 'invoice' },
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../../shared/components/document-editor.component').then((m) => m.DocumentEditorComponent),
  },
  {
    path: ':id',
    title: 'تعديل فاتورة | Benzed X',
    data: { type: 'invoice' },
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../../shared/components/document-editor.component').then((m) => m.DocumentEditorComponent),
  },
];
