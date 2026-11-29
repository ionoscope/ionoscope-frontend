import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { describe, it, expect } from 'vitest';
import { WeeklyOnlyComponent } from './weekly-only.component';
import { WeeklyService } from '../../core/api/weekly.service';
import { ArchiveService } from '../../core/api/archive.service';
import { ObservationsService } from '../../core/api/observations.service';
import { environment } from '../../../environments/environment';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting(), {
  teardown: { destroyAfterEach: true },
});

describe('Station data without predictions', () => {
  it('loads observations and archive even when weekly model fails', async () => {
    const original = environment.useMocks;
    environment.useMocks = false;
    let archiveLoaded = false;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: WeeklyService,
          useValue: {
            load: async () => {
              throw Error('no weekly model');
            },
          },
        },
        {
          provide: ObservationsService,
          useValue: {
            load: async () => ({
              station: 'DB049',
              observed: [{ t: '2026-11-27T10:00:00Z', value: 5.2 }],
            }),
          },
        },
        {
          provide: ArchiveService,
          useValue: {
            load: async () => {
              archiveLoaded = true;
              return { station: 'DB049', items: [] };
            },
          },
        },
      ],
    });
    // Test orchestration without creating Plotly or its browser resize observer.
    TestBed.overrideComponent(WeeklyOnlyComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(WeeklyOnlyComponent);
    try {
      // Vitest uses JIT without Angular's signal-input compiler transform.
      Object.defineProperty(fixture.componentInstance, 'station', { value: () => 'DB049' });
      fixture.detectChanges();
      await fixture.whenStable();
      expect(fixture.componentInstance.latest()?.value).toBe(5.2);
      expect(fixture.componentInstance.weekly()).toBeNull();
      expect(archiveLoaded).toBe(true);
    } finally {
      fixture.destroy();
      environment.useMocks = original;
    }
  });
});
