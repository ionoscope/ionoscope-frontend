import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { webcrypto } from 'node:crypto';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { environment } from '../../environments/environment';
import { ApiService } from '../core/api/api.service';
import { Preset, SavedPlace } from '../core/api/preferences.service';
import { MOCK_ACCOUNT, MOCK_INVITE, MOCK_PRESETS } from './account-fixtures';
import { mockApiInterceptor } from './mock-api.interceptor';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

describe('mock account API', () => {
  const originalMocks = environment.useMocks;
  let client: HttpClient;
  const api = environment.apiUrl;

  beforeEach(() => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([mockApiInterceptor]))],
    });
    sessionStorage.clear();
    environment.useMocks = true;
    vi.stubGlobal('crypto', webcrypto);
    client = TestBed.inject(HttpClient);
  });

  afterEach(() => {
    environment.useMocks = originalMocks;
    vi.unstubAllGlobals();
  });

  it('returns only the status of a saved personal key', async () => {
    await firstValueFrom(client.post(api + '/auth/login', MOCK_ACCOUNT));
    const url = api + '/me/llm-key';
    const status = {
      available: true,
      configured: true,
      provider: 'polza',
      last4: 'abcd',
      readable: true,
    };
    const saved = await firstValueFrom(
      client.put(url, { provider: 'polza', api_key: 'demo-personal-secret-abcd' }),
    );
    expect([saved, await firstValueFrom(client.get(url))]).toEqual([status, status]);
  });

  it('deletes a personal key and shows the default status', async () => {
    await firstValueFrom(client.post(api + '/auth/login', MOCK_ACCOUNT));
    const url = api + '/me/llm-key';
    await firstValueFrom(
      client.put(url, { provider: 'deepseek', api_key: 'demo-personal-secret-abcd' }),
    );
    const deleted = await firstValueFrom(client.delete(url, { observe: 'response' }));
    expect([deleted.status, await firstValueFrom(client.get(url))]).toEqual([
      204,
      { available: true, configured: false, provider: null, last4: null, readable: true },
    ]);
  });

  it('runs the invite flow and scopes saved items and defaults to the new account', async () => {
    const inviteUrl = api + '/auth/invite/' + MOCK_INVITE.token;
    const me = () => firstValueFrom(client.get(api + '/auth/me'));
    const logout = () =>
      firstValueFrom(client.post(api + '/auth/logout', null, { observe: 'response' }));
    await expect(me()).rejects.toMatchObject({ status: 401 });
    await expect(firstValueFrom(client.get(inviteUrl))).resolves.toEqual({
      email: MOCK_INVITE.email,
    });
    await expect(
      firstValueFrom(client.post(inviteUrl, { password: 'too short' })),
    ).rejects.toMatchObject({ status: 422 });
    const password = 'a demo password';
    await expect(firstValueFrom(client.post(inviteUrl, { password }))).resolves.toEqual({
      email: MOCK_INVITE.email,
    });
    await expect(firstValueFrom(client.get(inviteUrl))).rejects.toMatchObject({ status: 404 });
    await expect(me()).resolves.toEqual({ email: MOCK_INVITE.email, is_admin: false });

    const defaults = { role: 'aviation_emergency', stations: ['TR169'] };
    await expect(firstValueFrom(client.put(api + '/me/defaults', defaults))).resolves.toEqual(
      defaults,
    );
    const presetBody = {
      name: 'Полёт',
      role: defaults.role,
      profile: { route: 'Пулково — Хельсинки' },
    };
    const created = await firstValueFrom(
      client.post<Preset>(api + '/me/presets', presetBody, { observe: 'response' }),
    );
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject(presetBody);
    const item = api + '/me/presets/' + created.body?.id;
    const renamed = { ...presetBody, name: 'Следующий полёт' };
    await expect(firstValueFrom(client.put(item, renamed))).resolves.toMatchObject(renamed);
    const place = await firstValueFrom(
      client.post<SavedPlace>(api + '/me/places', {
        name: 'Пулково',
        latitude: 59.8,
        longitude: 30.3,
        note: null,
      }),
    );
    expect(place).toMatchObject({ name: 'Пулково', latitude: 59.8, longitude: 30.3, note: null });

    expect((await logout()).status).toBe(204);
    await expect(me()).rejects.toBeInstanceOf(HttpErrorResponse);
    await firstValueFrom(client.post(api + '/auth/login', MOCK_ACCOUNT));
    await expect(firstValueFrom(client.delete(item))).rejects.toMatchObject({ status: 404 });
    await expect(
      firstValueFrom(client.delete(api + '/me/places/' + place.id)),
    ).rejects.toMatchObject({ status: 404 });
    await expect(firstValueFrom(client.get(api + '/me/presets'))).resolves.toEqual(MOCK_PRESETS);
    expect((await TestBed.inject(ApiService).stations()).every((station) => station.active)).toBe(
      true,
    );

    await logout();
    await firstValueFrom(client.post(api + '/auth/login', { email: MOCK_INVITE.email, password }));
    await expect(firstValueFrom(client.get(api + '/me/defaults'))).resolves.toEqual(defaults);
    await expect(
      firstValueFrom(client.delete(item, { observe: 'response' })),
    ).resolves.toMatchObject({ status: 204 });
  });

  it('manages mock accounts and accepts the latest invite with the assigned role', async () => {
    const url = api + '/admin/users';
    const email = 'new+admin@example.test';
    const path = `${url}/${encodeURIComponent(email)}`;
    const password = 'a demo password';
    const me = () => firstValueFrom(client.get(api + '/auth/me'));
    const list = () => firstValueFrom(client.get(url));
    const login = () => firstValueFrom(client.post(api + '/auth/login', MOCK_ACCOUNT));
    const inviteEndpoint = (link: string) => api + '/auth' + new URL(link).pathname;
    const error = (status: number, code: string) => ({ status, error: { detail: { code } } });

    await expect(list()).rejects.toMatchObject(error(401, 'unauthenticated'));
    await login();
    await expect(me()).resolves.toEqual({ email: MOCK_ACCOUNT.email, is_admin: true });
    await expect(
      firstValueFrom(client.post(url, { email: 'invalid', is_admin: false })),
    ).rejects.toMatchObject({ status: 422 });
    const created = await firstValueFrom(
      client.post<{ invite_url: string }>(url, { email, is_admin: false }, { observe: 'response' }),
    );
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ email });
    const original = inviteEndpoint(created.body?.invite_url ?? '');
    await expect(list()).resolves.toContainEqual({
      email,
      is_admin: false,
      status: 'invited',
      created_at: expect.any(String),
    });

    await expect(firstValueFrom(client.post(original, { password }))).resolves.toEqual({ email });
    await expect(list()).rejects.toMatchObject(error(403, 'forbidden'));
    await login();
    await expect(
      firstValueFrom(client.put(path + '/admin', { is_admin: true }, { observe: 'response' })),
    ).resolves.toMatchObject({ status: 200 });
    const reset = await firstValueFrom(client.post<{ invite_url: string }>(path + '/reset', null));
    const replacement = inviteEndpoint(reset.invite_url);
    expect(replacement).not.toBe(original);
    await expect(firstValueFrom(client.get(original))).rejects.toMatchObject({ status: 404 });
    await expect(
      firstValueFrom(client.post(api + '/auth/login', { email, password })),
    ).rejects.toMatchObject({ status: 401 });
    await firstValueFrom(client.post(replacement, { password }));
    await expect(me()).resolves.toEqual({ email, is_admin: true });

    await expect(
      firstValueFrom(client.put(path + '/admin', { is_admin: false })),
    ).rejects.toMatchObject(error(409, 'conflict'));
    await expect(firstValueFrom(client.post(path + '/disable', null))).rejects.toMatchObject(
      error(409, 'conflict'),
    );
    await login();
    await expect(
      firstValueFrom(client.post(path + '/disable', null, { observe: 'response' })),
    ).resolves.toMatchObject({ status: 204 });
    await expect(list()).resolves.toContainEqual(
      expect.objectContaining({ email, status: 'disabled' }),
    );
    await expect(
      firstValueFrom(client.post(api + '/auth/login', { email, password })),
    ).rejects.toMatchObject({ status: 401 });
  });
});
