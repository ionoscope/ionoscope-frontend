import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionService } from '../../core/auth/session.service';
import { errorInterceptor } from '../../core/interceptors/error.interceptor';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle.component';
import { UsersComponent } from './users.component';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

const url = '/api/v1/admin/users';
const email = 'pilot+admin@example.test';
const user = { email, is_admin: false, status: 'active', created_at: '2026-12-07T00:00:00Z' };
const inviteUrl = 'https://ionoscope.example.test/invite/new-token';

describe('admin users page', () => {
  let fixture: ComponentFixture<UsersComponent>;
  let page: HTMLElement;
  let http: HttpTestingController;
  const signedInUser = signal({ email: 'admin@example.test' });
  const unauthorized = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    signedInUser.set({ email: 'admin@example.test' });
    unauthorized.mockClear();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: SessionService, useValue: { user: signedInUser, unauthorized } },
      ],
    });
    TestBed.overrideComponent(ThemeToggleComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(UsersComponent);
    page = fixture.nativeElement;
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    http?.verify();
  });

  async function listUsers(users = [user]) {
    (await vi.waitFor(() => http.expectOne({ method: 'GET', url }))).flush(users);
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function button(label: string, container = page): HTMLButtonElement {
    const element = Array.from(container.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    if (!element) throw Error(`Expected a button with label "${label}"`);
    return element;
  }

  function submitInvite(address: string, admin: boolean) {
    const form = page.querySelector<HTMLFormElement>(
      'section[aria-labelledby=invite-heading] form',
    );
    const field = form?.querySelector<HTMLInputElement>('input[type=email]');
    const role = form?.querySelector<HTMLInputElement>('input[type=checkbox]');
    if (!form || !field || !role) throw Error('Expected an invite form');
    field.value = address;
    role.checked = admin;
    form.requestSubmit();
  }

  async function confirm(label: string) {
    const dialog = await vi.waitFor(() => {
      const element = document.querySelector<HTMLElement>('[role=dialog]');
      if (!element) throw Error('Expected a confirmation dialog');
      return element;
    });
    button(label, dialog).click();
  }

  it('lists the email, role and status and displays and copies a new invite link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: { writeText } } }));
    await listUsers();
    expect(page.textContent).toContain(email);
    expect(page.textContent).toContain('Пользователь');
    expect(page.textContent).toContain('Активен');

    submitInvite('new@example.test', true);
    const invite = http.expectOne({ method: 'POST', url });
    expect(invite.request.body).toEqual({ email: 'new@example.test', is_admin: true });
    invite.flush(
      { email: 'new@example.test', invite_url: inviteUrl },
      { status: 201, statusText: 'Created' },
    );
    await listUsers([
      user,
      { ...user, email: 'new@example.test', is_admin: true, status: 'invited' },
    ]);

    expect(page.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(inviteUrl);
    button('Копировать ссылку').click();
    expect(writeText).toHaveBeenCalledExactlyOnceWith(inviteUrl);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.textContent).toContain('Ссылка скопирована.');
  });

  it('creates a guest link using the selected local deadline without an email', async () => {
    await listUsers();
    const form = page.querySelector<HTMLFormElement>('#guest-profile-form');
    expect(form?.hidden).toBe(true);
    button('Создать гостевой профиль').click();
    fixture.detectChanges();
    expect(form?.hidden).toBe(false);
    http.expectNone(url + '/guest-invite');
    fixture.componentInstance.guestDate.set('2099-12-20');
    fixture.componentInstance.guestTime.set('14:30');
    fixture.detectChanges();
    button('Создать гостевую ссылку').click();
    const invite = http.expectOne({ method: 'POST', url: url + '/guest-invite' });
    const expiresAt = new Date('2099-12-20T14:30').toISOString();
    expect(invite.request.body).toEqual({ expires_at: expiresAt });
    const guestUrl = 'https://ionoscope.example.test/invite/guest/test-token';
    invite.flush({ invite_url: guestUrl, expires_at: expiresAt });
    await listUsers();

    expect(page.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(guestUrl);
    expect(page.textContent).toContain('20.12.2099 14:30');
    expect(form?.hidden).toBe(true);
  });

  it.each([
    ['Новая ссылка', 'Создать ссылку', 'POST', 'reset', null, false],
    ['Отключить', 'Отключить', 'POST', 'disable', null, false],
    ['Назначить администратором', 'Назначить', 'PUT', 'admin', { is_admin: true }, false],
    ['Отозвать права администратора', 'Отозвать права', 'PUT', 'admin', { is_admin: false }, true],
  ] as const)(
    'confirms %s before sending the encoded request',
    async (label, action, method, path, body, isAdmin) => {
      await listUsers([{ ...user, is_admin: isAdmin }]);
      button(label).click();
      const endpoint = `${url}/${encodeURIComponent(email)}/${path}`;
      http.expectNone(endpoint);
      await confirm(action);

      const request = await vi.waitFor(() => http.expectOne({ method, url: endpoint }));
      expect(request.request.body).toEqual(body);
      if (path === 'disable') request.flush(null, { status: 204, statusText: 'No Content' });
      else request.flush(path === 'reset' ? { email, invite_url: inviteUrl } : {});
      await listUsers();
      if (path === 'reset') {
        expect(page.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(inviteUrl);
      }
    },
  );

  it('does not mutate an account when confirmation is cancelled', async () => {
    await listUsers();
    button('Отключить').click();
    await confirm('Отмена');
    await fixture.whenStable();
    http.expectNone((request) => request.method !== 'GET');
  });

  it('keeps the new link available when resetting the current admin revokes their session', async () => {
    signedInUser.set({ email });
    await listUsers([{ ...user, is_admin: true }]);
    button('Новая ссылка').click();
    await confirm('Создать ссылку');
    const reset = await vi.waitFor(() =>
      http.expectOne(`${url}/${encodeURIComponent(email)}/reset`),
    );
    reset.flush({ email, invite_url: inviteUrl });
    await fixture.whenStable();
    fixture.detectChanges();

    http.expectNone({ method: 'GET', url });
    expect(unauthorized).toHaveBeenCalledExactlyOnceWith(false);
    expect(page.querySelector<HTMLInputElement>('input[readonly]')?.value).toBe(inviteUrl);
    expect(page.querySelector('.user-list')).toBeNull();
  });

  it('shows a Russian error when the list returns 403', async () => {
    http
      .expectOne(url)
      .flush(
        { detail: { code: 'forbidden', message: 'Admin required' } },
        { status: 403, statusText: 'Forbidden' },
      );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      'Требуются права администратора.',
    );
  });

  it('explains the 409 protection for disabling an admin', async () => {
    await listUsers();
    button('Отключить').click();
    await confirm('Отключить');
    const disable = await vi.waitFor(() =>
      http.expectOne(`${url}/${encodeURIComponent(email)}/disable`),
    );
    disable.flush(
      { detail: { code: 'conflict', message: 'Cannot disable this administrator' } },
      { status: 409, statusText: 'Conflict' },
    );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      'Нельзя отключить или лишить прав себя либо последнего активного администратора.',
    );
  });

  it('shows a Russian validation error when the invite returns 422', async () => {
    await listUsers();
    submitInvite('pilot@example.test', false);
    http
      .expectOne({ method: 'POST', url })
      .flush(
        { detail: { code: 'invalid_request', message: 'Invalid email' } },
        { status: 422, statusText: 'Unprocessable Content' },
      );
    await fixture.whenStable();
    fixture.detectChanges();
    expect(page.querySelector('[role=alert]')?.textContent).toContain(
      'Укажите корректный адрес электронной почты.',
    );
  });
});
