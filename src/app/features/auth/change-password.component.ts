import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { SessionService } from '../../core/auth/session.service';
import { appError } from '../../core/api/errors';

@Component({
  selector: 'app-change-password',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2>Сменить свой пароль</h2>
    <p class="muted">Минимум 12 символов. После смены пароля остальные сеансы будут завершены.</p>
    <form (submit)="$event.preventDefault(); save(current, password, confirmation)">
      <label class="ref-field-label"
        >Текущий пароль
        <input
          #current
          type="password"
          autocomplete="current-password"
          required
          [disabled]="busy()"
        />
      </label>
      <label class="ref-field-label"
        >Новый пароль
        <input
          #password
          type="password"
          autocomplete="new-password"
          minlength="12"
          required
          [disabled]="busy()"
        />
      </label>
      <label class="ref-field-label"
        >Повторите новый пароль
        <input
          #confirmation
          type="password"
          autocomplete="new-password"
          minlength="12"
          required
          [disabled]="busy()"
        />
      </label>
      <button class="primary-button" type="submit" [disabled]="busy()">
        {{ busy() ? 'Сохраняем…' : 'Сменить пароль' }}
      </button>
      @if (error()) {
        <p class="notice error" role="alert">{{ error() }}</p>
      }
      @if (success()) {
        <p role="status">Пароль изменён.</p>
      }
    </form>
  `,
  styles: `
    .ref-field-label {
      width: min(100%, 32rem);
    }
    h2 {
      font-size: 1.125rem;
      font-weight: 600;
    }
  `,
})
export class ChangePasswordComponent {
  private readonly session = inject(SessionService);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly success = signal(false);

  async save(
    current: HTMLInputElement,
    password: HTMLInputElement,
    confirmation: HTMLInputElement,
  ): Promise<void> {
    if (this.busy()) return;
    this.error.set('');
    this.success.set(false);
    if (password.value !== confirmation.value) {
      this.error.set('Новые пароли не совпадают.');
      confirmation.focus();
      return;
    }
    this.busy.set(true);
    try {
      await this.session.changePassword(current.value, password.value);
      current.form?.reset();
      this.success.set(true);
    } catch (error: unknown) {
      const failure = appError(error);
      this.error.set(
        failure.code === 'current_password_invalid'
          ? 'Неверный текущий пароль.'
          : failure.status === 422
            ? 'Новый пароль должен содержать минимум 12 символов.'
            : failure.message,
      );
    } finally {
      this.busy.set(false);
    }
  }
}
