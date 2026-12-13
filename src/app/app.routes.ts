import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'الرئيسية | Benzed X',
    loadComponent: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'quotations',
    loadChildren: () => import('./features/quotations/quotations.routes').then((m) => m.QUOTATION_ROUTES),
  },
  {
    path: 'invoices',
    loadChildren: () => import('./features/invoices/invoices.routes').then((m) => m.INVOICE_ROUTES),
  },
  {
    path: 'history',
    title: 'سجل المستندات | Benzed X',
    loadComponent: () =>
      import('./features/document-history/document-history.component').then((m) => m.DocumentHistoryComponent),
  },
  {
    path: 'settings',
    title: 'إعدادات الشركة | Benzed X',
    loadComponent: () =>
      import('./features/company-settings/company-settings.component').then((m) => m.CompanySettingsComponent),
  },
  { path: '**', redirectTo: '' },
];
