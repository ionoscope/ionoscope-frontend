import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { expect, it } from 'vitest';
import { environment } from '../../../environments/environment';
import { DatasetExplanationComponent } from './dataset-explanation.component';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());

it('shows the personal key rejection on a dataset report', async () => {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(DatasetExplanationComponent);
  Object.assign(fixture.componentInstance, {
    station: signal('TR169'),
    kind: signal('observations'),
    role: signal('geodesist'),
  });
  fixture.detectChanges();

  TestBed.inject(HttpTestingController)
    .expectOne(environment.apiUrl + '/explain/dataset')
    .flush(
      { detail: { code: 'personal_llm_key_rejected' } },
      { status: 424, statusText: 'Failed Dependency' },
    );
  await fixture.whenStable();
  const element: HTMLElement = fixture.nativeElement;
  expect(element.querySelector('[role="status"]')?.textContent).toContain(
    'Провайдер отклонил ваш личный ключ, проверьте его в «Настройках»',
  );
});
