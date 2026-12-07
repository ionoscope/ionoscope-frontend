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
    await expect(me()).resolves.toEqual({ email: MOCK_INVITE.email });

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
});
