import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'error' | 'info';

export interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  action?: { label: string; run: () => void };
}

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

/** Toasts and confirmation dialogs (Arabic, rendered by the app shell). */
@Injectable({ providedIn: 'root' })
export class UiService {
  readonly toasts = signal<Toast[]>([]);
  readonly confirmState = signal<PendingConfirm | null>(null);
  private seq = 0;

  toast(message: string, kind: ToastKind = 'success', action?: Toast['action'], durationMs = 4500): void {
    const id = ++this.seq;
    this.toasts.update((list) => [...list, { id, kind, message, action }]);
    if (durationMs > 0) setTimeout(() => this.dismiss(id), durationMs);
  }

  success(message: string): void {
    this.toast(message, 'success');
  }

  error(message: string): void {
    this.toast(message, 'error', undefined, 7000);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  confirm(options: ConfirmOptions): Promise<boolean> {
    this.confirmState()?.resolve(false);
    return new Promise((resolve) => this.confirmState.set({ ...options, resolve }));
  }

  resolveConfirm(ok: boolean): void {
    const pending = this.confirmState();
    this.confirmState.set(null);
    pending?.resolve(ok);
  }
}

/** Turns any thrown value into an Arabic message for the user. */
export function errorMessage(err: unknown, fallback = 'حدث خطأ غير متوقع. حاول مرة أخرى.'): string {
  if (err instanceof Error && /[؀-ۿ]/.test(err.message)) return err.message;
  return fallback;
}
