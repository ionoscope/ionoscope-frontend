import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle.component';
import { ChangePasswordComponent } from './change-password.component';

@Component({
  selector: 'app-account',
  imports: [RouterLink, ThemeToggleComponent, ChangePasswordComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<main class="onboarding" id="main-content">
    <header class="onboarding-header">
      <a class="text-button" routerLink="/">К прогнозу</a><app-theme-toggle />
    </header>
    <h1>Моя учётная запись</h1>
    <app-change-password />
  </main>`,
})
export class AccountComponent {}
