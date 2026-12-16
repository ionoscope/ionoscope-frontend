import { Dialog } from '@angular/cdk/dialog';
import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { PRIMARY_OUTLET, Router, UrlTree } from '@angular/router';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { HistoryStore } from '../../state/history.store';
import { SelectionStore } from '../../state/selection.store';
import { TaskContextStore } from '../../state/task-context.store';
import { PreferencesDefaults, PreferencesService } from '../api/preferences.service';

interface Account {
  email: string;
}

interface SessionAccount extends Account {
  is_admin: boolean;
  guest_expires_at?: number;
}

export const SESSION_GUARD_REQUEST = new HttpContextToken(() => false);

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly dialog = inject(Dialog);
  private readonly preferences = inject(PreferencesService);
  private readonly selection = inject(SelectionStore);
  private readonly tasks = inject(TaskContextStore);
  private readonly history = inject(HistoryStore);
  private readonly url = environment.apiUrl + '/auth';
  private readonly account = signal<SessionAccount | null>(null);
  private readonly accountDefaults = signal<PreferencesDefaults | null>(null);
  private guestTimer?: ReturnType<typeof setTimeout>;
  readonly user = this.account.asReadonly();
  readonly isAdmin = computed(() => this.user()?.is_admin === true);
  readonly defaults = this.accountDefaults.asReadonly();

  async check(url: string): Promise<true | UrlTree> {
    const context = new HttpContext().set(SESSION_GUARD_REQUEST, true);
    try {
      const user = await firstValueFrom(
        this.http.get<SessionAccount>(this.url + '/me', { context }).pipe(timeout(12_000)),
      );
      if (this.user()?.email !== user.email) {
        this.accountDefaults.set(null);
        this.selection.useAccount(user.email);
        this.tasks.useAccount(user.email);
        this.history.useAccount(user.email);
      }
      this.account.set(user);
      clearTimeout(this.guestTimer);
      if (user.guest_expires_at) {
        this.scheduleGuestExpiry(user.guest_expires_at * 1000);
      }
      if (!this.defaults()) {
        const defaults = await this.preferences
          .defaults(context)
          .catch((): PreferencesDefaults => ({ role: null, stations: [] }));
        if (!this.user()) return this.loginUrl(url);
        if (this.user()?.email === user.email) this.accountDefaults.set(defaults);
      }
      return true;
    } catch {
      this.expire();
      return this.loginUrl(url);
    }
  }

  async login(email: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post<Account>(this.url + '/login', { email, password }));
    const returnUrl = this.router.parseUrl(this.router.url).queryParamMap.get('returnUrl');
    await this.router.navigateByUrl(this.destination(returnUrl) ?? '/', { replaceUrl: true });
  }

  invite(token: string): Promise<Account> {
    return firstValueFrom(this.http.get<Account>(this.inviteUrl(token)));
  }

  async acceptInvite(token: string, password: string): Promise<void> {
    await firstValueFrom(this.http.post<Account>(this.inviteUrl(token), { password }));
    await this.router.navigateByUrl('/', { replaceUrl: true });
  }

  async acceptGuestInvite(token: string): Promise<void> {
    await firstValueFrom(
      this.http.post<Account>(this.url + '/invite/guest/' + encodeURIComponent(token), null),
    );
    await this.router.navigateByUrl('/', { replaceUrl: true });
  }

  async changePassword(current_password: string, new_password: string): Promise<void> {
    await firstValueFrom(
      this.http.post<void>(this.url + '/password', { current_password, new_password }),
    );
  }

  async logout(): Promise<void> {
    await firstValueFrom(this.http.post<void>(this.url + '/logout', null)).catch(() => undefined);
    this.expire();
    this.selection.clear();
    this.tasks.clear();
    this.history.forget();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  async saveDefaults(defaults: PreferencesDefaults): Promise<void> {
    const email = this.user()?.email;
    const saved = await this.preferences.saveDefaults(defaults);
    if (this.user()?.email === email) this.accountDefaults.set(saved);
  }

  unauthorized(redirect: boolean): void {
    this.expire();
    if (!redirect) return;
    const pending = this.router.currentNavigation()?.finalUrl;
    const current = pending ? this.router.serializeUrl(pending) : this.router.url;
    const path = this.router.parseUrl(current).root.children[PRIMARY_OUTLET]?.segments[0]?.path;
    if (path !== 'login')
      void this.router.navigateByUrl(this.loginUrl(current), { replaceUrl: true });
  }

  private scheduleGuestExpiry(deadline: number): void {
    const remaining = deadline - Date.now();
    this.guestTimer = setTimeout(
      () => {
        if (Date.now() >= deadline) {
          this.unauthorized(true);
        } else {
          this.scheduleGuestExpiry(deadline);
        }
      },
      Math.max(0, Math.min(remaining, 2_147_483_647)),
    );
  }

  private expire(): void {
    clearTimeout(this.guestTimer);
    if (this.user()) this.dialog.closeAll();
    this.account.set(null);
    this.accountDefaults.set(null);
  }

  private loginUrl(url: string): UrlTree {
    const returnUrl = this.destination(url);
    return this.router.createUrlTree(['/login'], { queryParams: { returnUrl } });
  }

  private destination(url: string | null): UrlTree | null {
    if (!url?.startsWith('/') || url.startsWith('//') || url.includes('\\')) return null;
    const tree = this.router.parseUrl(url);
    const path = tree.root.children[PRIMARY_OUTLET]?.segments[0]?.path;
    return path === 'login' || path === 'invite' ? null : tree;
  }

  private inviteUrl(token: string): string {
    return this.url + '/invite/' + encodeURIComponent(token);
  }
}
