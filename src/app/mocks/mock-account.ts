import { HttpErrorResponse, HttpRequest, HttpResponse } from '@angular/common/http';
import { AdminUser } from '../core/api/admin-users.service';
import { isRole, record } from '../core/api/guards';
import {
  EMPTY_LLM_KEY_STATUS,
  LLM_KEY_PATTERN,
  LlmKeyStatus,
  PreferencesDefaults,
  Preset,
  SavedPlace,
} from '../core/api/preferences.service';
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

interface MockUser extends AdminUser {
  inviteToken?: string;
  password?: string;
}

const key = 'ionoscope.mock-account.';
const session = key + 'session';
const usersKey = key + 'users';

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
  if (path === '/auth/login' && method === 'POST') return login(body);
  if (path.startsWith('/auth/invite/'))
    return acceptInvite(request, path.slice('/auth/invite/'.length));

  const users = mockUsers();
  const sessionEmail = SESSION_STORAGE.getItem(session);
  const current = users.find((user) => user.email === sessionEmail);
  if (current?.status !== 'active') return fail(401, 'unauthenticated');
  const { email, is_admin } = current;
  if (path === '/auth/me' && method === 'GET')
    return new HttpResponse({ body: { email, is_admin } });
  if (path === '/auth/logout' && method === 'POST') {
    SESSION_STORAGE.removeItem(session);
    return new HttpResponse({ status: 204 });
  }

  if (path === '/admin/users' || path.startsWith('/admin/users/'))
    return adminUsers(request, path, users, current);
  if (path === '/me/llm-key') return mockLlmKey(request, email);
  if (!path.startsWith('/me/')) return null;
  return mockPreferences(request, path, email);
}

function mockUsers(): MockUser[] {
  const saved = readJson(SESSION_STORAGE, usersKey) as MockUser[] | null;
  if (saved) return saved;
  const password = SESSION_STORAGE.getItem(key + 'invite') ?? undefined;
  const created_at = '2026-01-01T00:00:00.000Z';
  return [
    { email: MOCK_ACCOUNT.email, is_admin: true, status: 'active', created_at },
    {
      email: MOCK_INVITE.email,
      is_admin: false,
      status: password ? 'active' : 'invited',
      created_at,
      inviteToken: password ? undefined : MOCK_INVITE.token,
      password,
    },
  ];
}

function saveUsers(users: MockUser[]): void {
  SESSION_STORAGE.setItem(usersKey, JSON.stringify(users));
}

async function login(body: unknown): Promise<HttpResponse<unknown>> {
  if (!record(body) || typeof body['email'] !== 'string' || typeof body['password'] !== 'string')
    return fail(422, 'invalid_request');
  const email = body['email'].trim().toLowerCase();
  const password = body['password'];
  const user = mockUsers().find((user) => user.email === email);
  if (user?.status !== 'active') return fail(401, 'invalid_credentials');
  if (!user.password && email === MOCK_ACCOUNT.email && password === MOCK_ACCOUNT.password)
    return signIn(email);
  if (user.password && user.password === (await digest(password))) {
    const current = mockUsers().find((user) => user.email === email);
    if (current?.status === 'active' && current.password === user.password) return signIn(email);
  }
  return fail(401, 'invalid_credentials');
}

async function acceptInvite(
  { method, body }: HttpRequest<unknown>,
  token: string,
): Promise<HttpResponse<unknown>> {
  const invited = (users: MockUser[]) =>
    users.find((user) => token && user.inviteToken === token && user.status === 'invited');
  const user = invited(mockUsers());
  if (!user) return fail(404, 'invite_invalid');
  if (method === 'GET') return new HttpResponse({ body: { email: user.email } });
  if (method !== 'POST') return fail(404, 'not_found');
  if (
    !record(body) ||
    typeof body['password'] !== 'string' ||
    Array.from(body['password']).length < 12
  )
    return fail(422, 'invalid_request');
  const password = await digest(body['password']);
  const users = mockUsers();
  const current = invited(users);
  if (!current) return fail(404, 'invite_invalid');
  current.inviteToken = undefined;
  current.password = password;
  current.status = 'active';
  saveUsers(users);
  return signIn(current.email);
}

function adminUsers(
  { method, body }: HttpRequest<unknown>,
  path: string,
  users: MockUser[],
  current: MockUser,
): HttpResponse<unknown> {
  if (!current.is_admin) return fail(403, 'forbidden');
  const isLastAdmin = (user: MockUser) =>
    user.is_admin &&
    user.status === 'active' &&
    !users.some((other) => other !== user && other.is_admin && other.status === 'active');

  if (path === '/admin/users') {
    if (method === 'GET') return new HttpResponse({ body: users.map(publicUser) });
    if (method !== 'POST') return fail(404, 'not_found');
    if (!record(body) || typeof body['email'] !== 'string' || typeof body['is_admin'] !== 'boolean')
      return fail(422, 'invalid_request');
    const email = body['email'].trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(422, 'invalid_request');
    let user = users.find((user) => user.email === email);
    if (user) {
      if ((user === current && !body['is_admin']) || isLastAdmin(user))
        return fail(409, 'conflict');
      user.is_admin = body['is_admin'];
    } else {
      user = {
        email,
        is_admin: body['is_admin'],
        status: 'invited',
        created_at: new Date().toISOString(),
      };
      users.push(user);
    }
    return issueInvite(users, user, 201);
  }

  const [, , , encodedEmail, action, extra] = path.split('/');
  if (!encodedEmail || extra !== undefined) return fail(404, 'not_found');
  const email = decodeURIComponent(encodedEmail);
  const user = users.find((user) => user.email === email);
  if (!user) return fail(404, 'not_found');

  if (action === 'reset' && method === 'POST') {
    if (isLastAdmin(user)) return fail(409, 'conflict');
    return issueInvite(users, user, 200);
  }
  if (action === 'disable' && method === 'POST') {
    if (user === current || isLastAdmin(user)) return fail(409, 'conflict');
    user.status = 'disabled';
    user.inviteToken = undefined;
    user.password = undefined;
    saveUsers(users);
    return new HttpResponse({ status: 204 });
  }
  if (action === 'admin' && method === 'PUT') {
    if (!record(body) || typeof body['is_admin'] !== 'boolean') return fail(422, 'invalid_request');
    if (!body['is_admin'] && (user === current || isLastAdmin(user))) return fail(409, 'conflict');
    user.is_admin = body['is_admin'];
    saveUsers(users);
    return new HttpResponse({ body: publicUser(user) });
  }
  return fail(404, 'not_found');
}

function publicUser({ email, is_admin, status, created_at }: MockUser): AdminUser {
  return { email, is_admin, status, created_at };
}

function issueInvite(users: MockUser[], user: MockUser, status: number): HttpResponse<unknown> {
  const token = crypto.randomUUID();
  user.status = 'invited';
  user.inviteToken = token;
  user.password = undefined;
  if (SESSION_STORAGE.getItem(session) === user.email) SESSION_STORAGE.removeItem(session);
  saveUsers(users);
  return new HttpResponse({
    status,
    body: { email: user.email, invite_url: `${location.origin}/invite/${token}` },
  });
}

function mockLlmKey({ method, body }: HttpRequest<unknown>, email: string): HttpResponse<unknown> {
  const storageKey = key + 'llm-key.' + email;
  if (method === 'GET') {
    const status = readJson(SESSION_STORAGE, storageKey) as LlmKeyStatus | null;
    return new HttpResponse({ body: status ?? EMPTY_LLM_KEY_STATUS });
  }
  if (method === 'DELETE') {
    SESSION_STORAGE.removeItem(storageKey);
    return new HttpResponse({ status: 204 });
  }
  if (method !== 'PUT') return fail(404, 'not_found');
  if (!record(body)) return fail(422, 'invalid_request');
  const provider = body['provider'];
  const input = body['api_key'];
  if ((provider !== 'deepseek' && provider !== 'polza') || typeof input !== 'string') {
    return fail(422, 'invalid_request');
  }
  const apiKey = input.trim();
  if (!LLM_KEY_PATTERN.test(apiKey)) return fail(422, 'invalid_request');
  const status: LlmKeyStatus = {
    available: true,
    configured: true,
    provider,
    last4: apiKey.slice(-4),
    readable: true,
  };
  SESSION_STORAGE.setItem(storageKey, JSON.stringify(status));
  return new HttpResponse({ body: status });
}

function mockPreferences(
  { method, body }: HttpRequest<unknown>,
  path: string,
  email: string,
): HttpResponse<unknown> {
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
