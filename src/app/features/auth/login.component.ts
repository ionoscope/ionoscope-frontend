import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { appError } from '../../core/api/errors';
import { SessionService } from '../../core/auth/session.service';
import { MOCK_ACCOUNT } from '../../mocks/account-fixtures';
import { AuthLayoutComponent } from './auth-layout.component';

@Component({
  selector: 'app-login',
  imports: [AuthLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-layout>
      <h1>Вход в IonoScope</h1>
      @if (demo) {
        <p class="muted">Демо · {{ demo.email }} / {{ demo.password }}</p>
      }
      <form (submit)="$event.preventDefault(); submit(email.value, password.value)">
        <label class="ref-field-label">
          Электронная почта
          <input #email type="email" autocomplete="username" required />
        </label>
        <label class="ref-field-label">
          Пароль
          <input #password type="password" autocomplete="current-password" required />
        </label>
        @if (error()) {
          <p class="notice error" role="alert">{{ error() }}</p>
        }
        <button class="primary-button" type="submit" [disabled]="busy()">Войти</button>
      </form>
    </app-auth-layout>
  `,
})
export class LoginComponent {
  private readonly session = inject(SessionService);
  readonly demo = environment.useMocks ? MOCK_ACCOUNT : null;
  readonly busy = signal(false);
  readonly error = signal('');

  async submit(email: string, password: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.login(email.trim(), password);
    } catch (error: unknown) {
      this.error.set(appError(error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
