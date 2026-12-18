import {
  ApplicationConfig,
  inject,
  isDevMode,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { TitleStrategy, provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { I18nTitleStrategy } from './core/i18n/title.strategy';
import { provideServiceWorker } from '@angular/service-worker';
import { routes } from './app.routes';
import { CompanySettingsService } from './core/services/company-settings.service';
import { IndexedDbService } from './core/services/indexed-db.service';
import { errorMessage } from './core/services/ui.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
    ),
    { provide: TitleStrategy, useExisting: I18nTitleStrategy },
    // Open the local database and load company settings before the first screen renders.
    provideAppInitializer(async () => {
      const settings = inject(CompanySettingsService);
      const idb = inject(IndexedDbService);
      try {
        await settings.load();
      } catch (err) {
        idb.fatalError.set(errorMessage(err, 'تعذر فتح قاعدة البيانات المحلية.'));
      }
    }),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      // Register right away so the app is cached for offline use after the first visit.
      registrationStrategy: 'registerImmediately',
    }),
  ],
};
