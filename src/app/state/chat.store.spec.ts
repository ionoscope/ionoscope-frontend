import { Injector, runInInjectionContext } from '@angular/core';
import { describe, expect, it, vi } from 'vitest';
import { ApiService } from '../core/api/api.service';
import { ForecastRequest, ForecastResponse } from '../core/api/api.models';
import { mockForecast } from '../mocks/fixtures';
import { ChatStore } from './chat.store';
import { HistoryStore } from './history.store';
import { STORAGE } from './storage';

describe('forecast concurrency', () => {
  it('keeps the chart data when automatic refresh fails and replaces it on recovery', async () => {
    let fail = false;
    let calls = 0;
    const injector = Injector.create({
      providers: [
        HistoryStore,
        {
          provide: ApiService,
          useValue: {
            forecast: async (request: ForecastRequest) => {
              calls++;
              if (fail) throw Error('temporarily unavailable');
              return mockForecast(request, Date.now() + calls * 1000, '');
            },
          },
        },
        { provide: STORAGE, useValue: { getItem: () => null, setItem: () => undefined } },
      ],
    });
    const chat = runInInjectionContext(injector, () => new ChatStore());
    await chat.request({ stations: ['TR169'], role: 'geodesist', parameter: 'foF2' });
    const entry = chat.history.active();
    if (!entry) throw Error('Expected an active history entry');
    const activeCard = () => {
      const card = chat.history.active()?.cards[0];
      if (!card) throw Error('Expected a station card');
      return card;
    };
    const original = activeCard().forecast;
    fail = true;
    await chat.refresh(entry, 'TR169');
    expect(activeCard().status).toBe('success');
    expect(activeCard().forecast).toBe(original);
    fail = false;
    await chat.refresh(entry, 'TR169');
    expect(activeCard().forecast).not.toBe(original);
    expect(activeCard().error).toBeNull();
  });
  it('processes five stations with at most three simultaneous requests', async () => {
    let active = 0;
    let maximum = 0;
    const completions: (() => void)[] = [];
    const forecast = (request: ForecastRequest) =>
      new Promise<ForecastResponse>((resolve) => {
        active++;
        maximum = Math.max(maximum, active);
        completions.push(() => {
          active--;
          resolve(mockForecast(request, Date.now(), ''));
        });
      });
    const injector = Injector.create({
      providers: [
        HistoryStore,
        { provide: ApiService, useValue: { forecast } },
        { provide: STORAGE, useValue: { getItem: () => null, setItem: () => undefined } },
      ],
    });
    const chat = runInInjectionContext(injector, () => new ChatStore());
    const pending = chat.request({
      stations: ['A', 'B', 'C', 'D', 'E'],
      role: 'geodesist',
      parameter: 'foF2',
    });
    expect(active).toBe(3);
    completions.shift()?.();
    await vi.waitFor(() => expect(completions.length).toBe(3));
    while (completions.length) {
      completions.shift()?.();
      await Promise.resolve();
    }
    await pending;
    expect(maximum).toBe(3);
    expect(chat.busy()).toBe(false);
    expect(chat.history.active()?.cards.every((card) => card.status === 'success')).toBe(true);
  });
});
