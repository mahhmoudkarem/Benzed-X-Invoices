import { Injectable, signal } from '@angular/core';
import { AUTH_CONFIG } from './auth.config';

const SESSION_KEY = 'bzx-session';
const SESSION_DAYS = 30;

interface Session {
  email: string;
  exp: number;
}

function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Owner login (single account). The password is checked against a salted PBKDF2 hash with Web Crypto,
 * so it works offline. This keeps casual users out of the app on a shared device; the data itself stays
 * in this browser's local storage, as before.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly loggedIn = signal(this.readSession() !== null);
  readonly email = (): string => (this.loggedIn() ? AUTH_CONFIG.email : '');
  private failures = 0;
  private lockedUntil = 0;

  private storage(remember: boolean): Storage {
    return remember ? localStorage : sessionStorage;
  }

  private readSession(): Session | null {
    for (const store of [localStorage, sessionStorage]) {
      try {
        const raw = store.getItem(SESSION_KEY);
        if (!raw) continue;
        const s = JSON.parse(raw) as Session;
        if (s.email === AUTH_CONFIG.email && s.exp > Date.now()) return s;
        store.removeItem(SESSION_KEY);
      } catch {
        /* ignore */
      }
    }
    return null;
  }

  /** Seconds left before another attempt is allowed (after 5 wrong passwords). */
  lockSeconds(): number {
    return Math.max(0, Math.ceil((this.lockedUntil - Date.now()) / 1000));
  }

  async login(email: string, password: string, remember: boolean): Promise<'ok' | 'invalid' | 'locked'> {
    if (this.lockSeconds() > 0) return 'locked';
    const emailOk = email.trim().toLowerCase() === AUTH_CONFIG.email.toLowerCase();
    const passOk = await this.checkPassword(password);
    if (!emailOk || !passOk) {
      this.failures++;
      if (this.failures >= 5) {
        this.lockedUntil = Date.now() + 30_000;
        this.failures = 0;
      }
      return 'invalid';
    }
    this.failures = 0;
    const session: Session = { email: AUTH_CONFIG.email, exp: Date.now() + (remember ? SESSION_DAYS : 1) * 86_400_000 };
    try {
      this.storage(remember).setItem(SESSION_KEY, JSON.stringify(session));
    } catch {
      /* private mode: stay logged in for this page only */
    }
    this.loggedIn.set(true);
    return 'ok';
  }

  logout(): void {
    for (const store of [localStorage, sessionStorage]) {
      try {
        store.removeItem(SESSION_KEY);
      } catch {
        /* ignore */
      }
    }
    this.loggedIn.set(false);
  }

  private async checkPassword(password: string): Promise<boolean> {
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: b64ToBytes(AUTH_CONFIG.salt), iterations: AUTH_CONFIG.iterations },
      key,
      256,
    );
    const a = new Uint8Array(bits);
    const b = b64ToBytes(AUTH_CONFIG.hash);
    if (a.length !== b.length) return false;
    let diff = 0;
    for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
    return diff === 0;
  }
}
