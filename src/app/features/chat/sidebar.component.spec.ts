import { Dialog } from '@angular/cdk/dialog';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import { SessionService } from '../../core/auth/session.service';
import { HistoryStore } from '../../state/history.store';
import { NotificationStore } from '../../state/notification.store';
import { SidebarComponent } from './sidebar.component';

try {
  TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting(), {
    teardown: { destroyAfterEach: true },
  });
} catch {
  // Another spec in the same worker already initialised the environment.
}

function mount(admin: boolean) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: SessionService, useValue: { isAdmin: signal(admin) } },
      { provide: HistoryStore, useValue: { entries: signal([]), newRequest: () => undefined } },
      { provide: NotificationStore, useValue: {} },
      { provide: Dialog, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(SidebarComponent);
  fixture.detectChanges();
  return fixture;
}

function sidebar(admin: boolean): HTMLElement {
  return mount(admin).nativeElement as HTMLElement;
}

describe('sidebar navigation', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('links admins to user management', () => {
    expect(
      sidebar(true).querySelector('a[href="/admin/users"]')?.textContent?.trim(),
      'an admin did not see the user management entry',
    ).toBe('Пользователи');
  });

  it('asks to set up a new request when «Новый запрос» is clicked', () => {
    const fixture = mount(Math.random() < 0.5);
    let requested = 0;
    fixture.componentInstance.newRequested.subscribe(() => requested++);
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.new-request')
      ?.click();
    expect(requested, '«Новый запрос» did not ask to set up a new request').toBe(1);
  });

  it('does not show user management to other users', () => {
    expect(
      sidebar(false).querySelector('a[href="/admin/users"]'),
      'a regular user saw the user management entry',
    ).toBeNull();
  });
});
