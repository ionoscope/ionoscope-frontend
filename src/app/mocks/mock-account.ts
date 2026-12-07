import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { isRole, record } from '../core/api/guards';
import { PreferencesDefaults, Preset, SavedPlace } from '../core/api/preferences.service';
import { readJson, SESSION_STORAGE } from '../state/storage';
import {
  MOCK_ACCOUNT,
  MOCK_DEFAULTS,
  MOCK_INVITE,
  MOCK_PLACES,
  MOCK_PRESETS,
} from './account-fixtures';

interface Preferences {
  presets: Preset[];
  places: SavedPlace[];
  defaults: PreferencesDefaults;
}

const key = 'ionoscope.mock-account.';
const session = key + 'session';
const invite = key + 'invite';

function fail(status: number, code: string): never {
  throw new HttpErrorResponse({ status, error: { detail: { code, message: code } } });
}

async function digest(password: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
  return Array.from(new Uint8Array(bytes)).join('.');
}

function signIn(email: string): HttpResponse<unknown> {
  SESSION_STORAGE.setItem(session, email);
  return new HttpResponse({ body: { email } });
}

export async function mockAccount(
  request: HttpRequest<unknown>,
  path: string,
): Promise<HttpResponse<unknown> | null> {
  const { method, body } = request;
  if (path === '/auth/login' && method === 'POST') {
    if (!record(body) || typeof body['email'] !== 'string' || typeof body['password'] !== 'string')
      return fail(422, 'invalid_request');
    const email = body['email'].toLowerCase();
    if (email === MOCK_ACCOUNT.email && body['password'] === MOCK_ACCOUNT.password)
      return signIn(email);
    const invited = SESSION_STORAGE.getItem(invite);
    if (email === MOCK_INVITE.email && invited && invited === (await digest(body['password'])))
      return signIn(email);
    return fail(401, 'invalid_credentials');
  }

  if (path.startsWith('/auth/invite/')) {
    if (path !== '/auth/invite/' + MOCK_INVITE.token || SESSION_STORAGE.getItem(invite))
      return fail(404, 'invite_invalid');
    if (method === 'GET') return new HttpResponse({ body: { email: MOCK_INVITE.email } });
    if (method === 'POST') {
      if (
        !record(body) ||
        typeof body['password'] !== 'string' ||
        Array.from(body['password']).length < 12
      )
        return fail(422, 'invalid_request');
      const password = await digest(body['password']);
      if (SESSION_STORAGE.getItem(invite)) return fail(404, 'invite_invalid');
      SESSION_STORAGE.setItem(invite, password);
      return signIn(MOCK_INVITE.email);
    }
    return fail(404, 'not_found');
  }

  const email = SESSION_STORAGE.getItem(session);
  if (!email) return fail(401, 'unauthenticated');
  if (path === '/auth/me' && method === 'GET') return new HttpResponse({ body: { email } });
  if (path === '/auth/logout' && method === 'POST') {
    SESSION_STORAGE.removeItem(session);
    return new HttpResponse({ status: 204 });
  }

  if (!path.startsWith('/me/')) return null;
  const preferencesKey = key + email;
  const preferences =
    (readJson(SESSION_STORAGE, preferencesKey) as Preferences | null) ??
    structuredClone(
      email === MOCK_ACCOUNT.email
        ? { presets: MOCK_PRESETS, places: MOCK_PLACES, defaults: MOCK_DEFAULTS }
        : { presets: [], places: [], defaults: { role: null, stations: [] } },
    );
  const persist = () => SESSION_STORAGE.setItem(preferencesKey, JSON.stringify(preferences));

  if (path === '/me/defaults') {
    if (method === 'GET') return new HttpResponse({ body: preferences.defaults });
    if (method === 'PUT') {
      if (
        !record(body) ||
        !(body['role'] === null || isRole(body['role'])) ||
        !Array.isArray(body['stations']) ||
        !body['stations'].every((station) => typeof station === 'string')
      )
        return fail(422, 'invalid_request');
      preferences.defaults = { role: body['role'], stations: body['stations'] };
      persist();
      return new HttpResponse({ body: preferences.defaults });
    }
  }

  const [, , collection, id, extra] = path.split('/');
  if (extra !== undefined || (collection !== 'presets' && collection !== 'places'))
    return fail(404, 'not_found');
  const items: (Preset | SavedPlace)[] = preferences[collection];
  if (method === 'GET' && !id) return new HttpResponse({ body: items });
  const index = items.findIndex((item) => item.id === id);
  if (method === 'DELETE' && index >= 0) {
    items.splice(index, 1);
    persist();
    return new HttpResponse({ status: 204 });
  }
  if ((method === 'POST' && !id) || (method === 'PUT' && index >= 0)) {
    const item = savedItem(collection, id ?? crypto.randomUUID(), body);
    if (index < 0) items.push(item);
    else items[index] = item;
    persist();
    return new HttpResponse({ status: method === 'POST' ? 201 : 200, body: item });
  }
  return fail(404, 'not_found');
}

function savedItem(
  collection: 'presets' | 'places',
  id: string,
  body: unknown,
): Preset | SavedPlace {
  if (!record(body) || typeof body['name'] !== 'string') return fail(422, 'invalid_request');
  const name = body['name'];
  if (collection === 'presets') {
    if (!isRole(body['role']) || !record(body['profile'])) return fail(422, 'invalid_request');
    return { id, name, role: body['role'], profile: body['profile'] };
  }
  const latitude = body['latitude'];
  const longitude = body['longitude'];
  const note = body['note'] ?? null;
  if (
    typeof latitude !== 'number' ||
    Math.abs(latitude) > 90 ||
    typeof longitude !== 'number' ||
    Math.abs(longitude) > 180 ||
    (note !== null && typeof note !== 'string')
  )
    return fail(422, 'invalid_request');
  return { id, name, latitude, longitude, note };
}
