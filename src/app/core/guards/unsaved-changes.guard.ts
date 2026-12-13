import { CanDeactivateFn } from '@angular/router';
import { CanLeave } from '../../shared/components/document-editor.component';

/** Asks before leaving an editor with unsaved changes. */
export const unsavedChangesGuard: CanDeactivateFn<CanLeave> = (component) =>
  component?.canLeave ? component.canLeave() : true;
