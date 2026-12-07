import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IconComponent } from '../../shared/ui/icon.component';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle.component';

@Component({
  selector: 'app-auth-layout',
  imports: [IconComponent, ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="onboarding auth-page" id="main-content">
      <header class="onboarding-header">
        <span class="brand"
          ><span class="brand-mark"><app-icon name="wave" /></span>IonoScope</span
        >
        <app-theme-toggle />
      </header>
      <section class="wizard auth-panel"><ng-content /></section>
    </main>
  `,
  styles: `
    .auth-page {
      gap: clamp(2rem, 8vh, 5rem);
    }
    .auth-panel {
      width: min(100%, 30rem);
      margin: 0 auto;
      overflow-wrap: anywhere;
    }
  `,
})
export class AuthLayoutComponent {}
