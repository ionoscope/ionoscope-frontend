import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { routes } from '../../app.routes';
import { AccountControlsComponent } from '../../features/auth/account-controls.component';
import { InviteComponent } from '../../features/auth/invite.component';
import { LoginComponent } from '../../features/auth/login.component';
import { MOCK_STATIONS } from '../../mocks/fixtures';
import { ApiService } from '../api/api.service';
import { errorInterceptor } from '../interceptors/error.interceptor';
import { sessionInterceptor } from '../interceptors/session.interceptor';
import { HistoryStore } from '../../state/history.store';
import { requireSession } from './session.guard';
import { SessionService } from './session.service';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

@Component({
  selector: 'app-session-test',
  imports: [AccountControlsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-account-controls />',
})
class ProtectedComponent {}

const prefix = '/api/v1';
const email = 'pilot@example.test';
const expired = { detail: { code: 'unauthenticated', message: 'Session expired' } };
const unauthorized = { status: 401, statusText: 'Unauthorized' };

describe('account session', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    TestBed.resetTestingModule();
    sessionStorage.clear();
    localStorage.clear();
    const adminRoute = routes
      .find((route) => route.canActivateChild)
      ?.children?.find((route) => route.path === 'admin/users');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor, sessionInterceptor])),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: LoginComponent },
          { path: 'invite/:token', component: InviteComponent },
          { path: '', redirectTo: 'chat', pathMatch: 'full' },
          {
            path: '',
            canActivateChild: [requireSession],
            children: [
              { path: 'chat', component: ProtectedComponent },
              {
                ...adminRoute,
                path: 'admin/users',
                loadComponent: undefined,
                component: ProtectedComponent,
              },
            ],
          },
        ]),
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    http?.verify();
  });

  function request(path: string, method: string) {
    return vi.waitFor(() => http.expectOne({ url: prefix + path, method }));
  }

  async function authenticated(isAdmin = false) {
    const me = await request('/auth/me', 'GET');
    expect(me.request.withCredentials).toBe(true);
    me.flush({ email, is_admin: isAdmin });
    (await request('/me/defaults', 'GET')).flush({ role: 'drone_pilot', stations: ['TR169'] });
  }

  it('loads account defaults and returns to the original URL after an API 401', async () => {
    const harness = await RouterTestingHarness.create();
    const original = '/chat?tab=forecast#first';
    const navigation = harness.navigateByUrl(original);
    await authenticated();
    await navigation;

    const session = TestBed.inject(SessionService);
    expect(session.defaults()).toEqual({ role: 'drone_pilot', stations: ['TR169'] });
    const api = firstValueFrom(TestBed.inject(HttpClient).get(prefix + '/observations/TR169'));
    const failure = expect(api).rejects.toMatchObject({ code: 'unauthenticated' });
    (await request('/observations/TR169', 'GET')).flush(expired, unauthorized);
    await failure;
    const router = TestBed.inject(Router);
    await vi.waitFor(() => expect(router.url).toContain('/login?'));
    expect(router.parseUrl(router.url).queryParams['returnUrl']).toBe(original);

    const login = session.login(email, 'some password');
    const signIn = await request('/auth/login', 'POST');
    expect(signIn.request.body).toEqual({ email, password: 'some password' });
    signIn.flush({ email });
    await authenticated();
    await login;
    expect(router.url).toBe(original);
  });

  it.each(['/chat?tab=forecast', '/admin/users'])('requires a session for %s', async (url) => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl(url);
    (await request('/auth/me', 'GET')).flush(expired, unauthorized);
    await navigation;
    const router = TestBed.inject(Router);
    expect(router.parseUrl(router.url).queryParams['returnUrl']).toBe(url);
  });

  it('opens the users route and shows its navigation link for an admin', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/admin/users');
    await authenticated(true);
    await navigation;

    expect(TestBed.inject(SessionService).isAdmin()).toBe(true);
    expect(TestBed.inject(Router).url).toBe('/admin/users');
    expect(
      harness.routeNativeElement?.querySelector('a[href="/admin/users"]')?.textContent?.trim(),
    ).toBe('Пользователи');
  });

  it('redirects a non-admin from the users route and hides the navigation link', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/admin/users');
    await authenticated();
    (await request('/auth/me', 'GET')).flush({ email, is_admin: false });
    await navigation;

    expect(TestBed.inject(SessionService).isAdmin()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/chat');
    expect(harness.routeNativeElement?.querySelector('a[href="/admin/users"]')).toBeNull();
  });

  it('opens an invite, sets the password and enters the signed-in app', async () => {
    const harness = await RouterTestingHarness.create();
    const page = await harness.navigateByUrl('/invite/test-token', InviteComponent);
    (await request('/auth/invite/test-token', 'GET')).flush({ email });
    await vi.waitFor(() => expect(page.email()).toBe(email));

    page.password.set('a long password');
    const submit = page.submit();
    const accept = await request('/auth/invite/test-token', 'POST');
    expect(accept.request.body).toEqual({ password: 'a long password' });
    accept.flush({ email });
    await authenticated();
    await submit;
    expect(TestBed.inject(SessionService).user()).toEqual({ email, is_admin: false });
    expect(TestBed.inject(Router).url).toBe('/chat');
  });

  it('logs out and clears the signed-in user', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/chat');
    await authenticated();
    await navigation;

    const session = TestBed.inject(SessionService);
    const logout = session.logout();
    (await request('/auth/logout', 'POST')).flush(null, { status: 204, statusText: 'No Content' });
    await logout;
    expect(session.user()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  it('hides the previous account history after logout', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/chat');
    await authenticated();
    await navigation;
    TestBed.inject(HistoryStore).add({ role: 'geodesist', stations: ['TR169'], parameter: 'foF2' });
    const logout = TestBed.inject(SessionService).logout();
    (await request('/auth/logout', 'POST')).flush(null, { status: 204, statusText: 'No Content' });
    await logout;
    expect(TestBed.inject(HistoryStore).entries()).toEqual([]);
  });

  it('clears the local session when the logout request fails', async () => {
    const harness = await RouterTestingHarness.create();
    const navigation = harness.navigateByUrl('/chat');
    await authenticated();
    await navigation;
    const session = TestBed.inject(SessionService);
    const logout = session.logout();
    (await request('/auth/logout', 'POST')).flush(expired, unauthorized);
    await logout;
    expect(session.user()).toBeNull();
  });

  it('does not request failed defaults again on every navigation', async () => {
    const harness = await RouterTestingHarness.create();
    const first = harness.navigateByUrl('/chat');
    (await request('/auth/me', 'GET')).flush({ email, is_admin: false });
    (await request('/me/defaults', 'GET')).flush(null, { status: 503, statusText: 'Unavailable' });
    await first;
    await harness.navigateByUrl('/login');
    const second = harness.navigateByUrl('/chat');
    (await request('/auth/me', 'GET')).flush({ email, is_admin: false });
    await second;
    http.expectNone(prefix + '/me/defaults');
  });

  it('requests active stations and excludes inactive entries', async () => {
    const result = TestBed.inject(ApiService).stations();
    (await request('/forecast/stations?active_only=true', 'GET')).flush({
      stations: [MOCK_STATIONS[0], { ...MOCK_STATIONS[1], active: false }],
    });
    expect(await result).toEqual([MOCK_STATIONS[0]]);
  });
});
