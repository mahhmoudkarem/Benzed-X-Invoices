import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';

/** QUOTATION: create (/new) and edit (/:id) share the reusable document editor. */
export const QUOTATION_ROUTES: Routes = [
  {
    path: 'new',
    title: 'عرض سعر جديد | Benzed X',
    data: { type: 'quotation' },
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../../shared/components/document-editor.component').then((m) => m.DocumentEditorComponent),
  },
  {
    path: ':id',
    title: 'تعديل عرض سعر | Benzed X',
    data: { type: 'quotation' },
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../../shared/components/document-editor.component').then((m) => m.DocumentEditorComponent),
  },
];
