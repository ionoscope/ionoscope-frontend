import { describe, expect, it } from 'vitest';
import { StaleBuild } from './stale-build';

function memory(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, value),
  };
}

function chunkError(): TypeError {
  return new TypeError(
    `Failed to fetch dynamically imported module: https://iono-scope.ru/chunk-${Math.random().toString(36).slice(2)}.js`,
  );
}

describe('stale build recovery', () => {
  it('reloads the page when a lazy chunk is missing', () => {
    const reloads: string[] = [];
    new StaleBuild(memory(), (url) => reloads.push(url)).recover(chunkError(), '/chat');
    expect(reloads, 'a missing chunk did not reload the page').toEqual(['/chat']);
  });

  it('does not reload twice for the same address', () => {
    const reloads: string[] = [];
    const build = new StaleBuild(memory(), (url) => reloads.push(url));
    build.recover(chunkError(), '/chat');
    build.recover(chunkError(), '/chat');
    expect(reloads, 'a second missing chunk caused a reload loop').toHaveLength(1);
  });

  it('does not reload for errors unrelated to loading code', () => {
    const reloads: string[] = [];
    new StaleBuild(memory(), (url) => reloads.push(url)).recover(
      new Error(`guard failed ${Math.random()}`),
      '/chat',
    );
    expect(reloads, 'an ordinary navigation error reloaded the page').toEqual([]);
  });

  it('reloads when Safari reports a failed module import', () => {
    const reloads: string[] = [];
    new StaleBuild(memory(), (url) => reloads.push(url)).recover(
      new TypeError('Importing a module script failed.'),
      '/admin/users',
    );
    expect(reloads, 'a Safari import failure did not reload the page').toEqual(['/admin/users']);
  });

  it('keeps working when session storage is unavailable', () => {
    const reloads: string[] = [];
    const broken = {
      ...memory(),
      getItem: () => {
        throw new Error('blocked');
      },
    };
    new StaleBuild(broken, (url) => reloads.push(url)).recover(chunkError(), '/chat');
    expect(reloads, 'blocked storage prevented recovery').toEqual([]);
  });
});
