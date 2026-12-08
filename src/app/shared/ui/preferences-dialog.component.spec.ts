import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { Subject } from 'rxjs';
import { beforeEach, expect, it } from 'vitest';
import { environment } from '../../../environments/environment';
import { ThemeStore } from '../../state/theme.store';
import { PreferencesDialogComponent } from './preferences-dialog.component';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

const url = environment.apiUrl + '/me/llm-key';
const empty = { available: true, configured: false, provider: null, last4: null, readable: true };
const configured = {
  available: true,
  configured: true,
  provider: 'deepseek',
  last4: 'abcd',
  readable: true,
};
let confirmation: Subject<boolean>;

beforeEach(() => {
  TestBed.resetTestingModule();
  confirmation = new Subject<boolean>();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: Dialog, useValue: { open: () => ({ closed: confirmation }) } },
      { provide: DialogRef, useValue: {} },
      { provide: ThemeStore, useValue: { theme: () => 'light' } },
    ],
  });
});

it('clears the password input after saving and displays the masked key', async () => {
  const fixture = TestBed.createComponent(PreferencesDialogComponent);
  const http = TestBed.inject(HttpTestingController);
  http.expectOne({ method: 'GET', url }).flush(empty);
  await fixture.whenStable();

  const element: HTMLElement = fixture.nativeElement;
  const input = element.querySelector<HTMLInputElement>('input[type="password"]');
  if (!input) throw new Error('The personal key input is missing');
  input.value = 'personal-example-abcd';
  input.form?.dispatchEvent(new Event('submit', { cancelable: true }));
  const request = http.expectOne({ method: 'PUT', url });
  request.flush(configured);
  await fixture.whenStable();

  expect([input.value, element.textContent]).toEqual([
    '',
    expect.stringContaining('Сохранён ключ DeepSeek · …abcd'),
  ]);
});

it('asks to save an unreadable key again', async () => {
  const fixture = TestBed.createComponent(PreferencesDialogComponent);
  TestBed.inject(HttpTestingController)
    .expectOne({ method: 'GET', url })
    .flush({ ...configured, readable: false });
  await fixture.whenStable();
  expect(
    (fixture.nativeElement as HTMLElement).textContent,
    'an unreadable key was not flagged for saving again',
  ).toContain('Сохранённый ключ DeepSeek · …abcd больше не читается сервером');
});

it('shows a note when personal keys are unavailable', async () => {
  const fixture = TestBed.createComponent(PreferencesDialogComponent);
  TestBed.inject(HttpTestingController)
    .expectOne({ method: 'GET', url })
    .flush({ ...empty, available: false });
  await fixture.whenStable();

  const element: HTMLElement = fixture.nativeElement;
  expect(element.textContent).toContain('Личные ключи языковой модели сейчас недоступны');
});

it('deletes the personal key only after confirmation', async () => {
  const fixture = TestBed.createComponent(PreferencesDialogComponent);
  const http = TestBed.inject(HttpTestingController);
  http.expectOne({ method: 'GET', url }).flush(configured);
  await fixture.whenStable();

  const element: HTMLElement = fixture.nativeElement;
  const remove = element.querySelector<HTMLButtonElement>('.llm-key-actions button[type="button"]');
  if (!remove) throw new Error('The delete button is missing');
  remove.click();
  http.expectNone({ method: 'DELETE', url });
  confirmation.next(true);
  await Promise.resolve();
  http.expectOne({ method: 'DELETE', url }).flush(null, { status: 204, statusText: 'No Content' });
  await fixture.whenStable();

  expect(element.textContent).toContain('Используется ключ сервера');
});
