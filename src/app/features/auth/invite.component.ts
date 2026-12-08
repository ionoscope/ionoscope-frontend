import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { appError } from '../../core/api/errors';
import { SessionService } from '../../core/auth/session.service';
import { AuthLayoutComponent } from './auth-layout.component';

@Component({
  selector: 'app-invite',
  imports: [AuthLayoutComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-auth-layout>
      <h1>Принять приглашение</h1>
      @if (email(); as address) {
        <p class="muted">{{ address }}</p>
        <form (submit)="$event.preventDefault(); submit()">
          <label class="ref-field-label">
            Новый пароль
            <input
              #field
              type="password"
              autocomplete="new-password"
              minlength="12"
              aria-describedby="invite-password-hint"
              (input)="password.set(field.value)"
              required
            />
            <span id="invite-password-hint" class="small">Не менее 12 символов</span>
          </label>
          <button class="primary-button" type="submit" [disabled]="busy() || !validPassword()">
            Установить пароль и войти
          </button>
        </form>
      } @else if (!error()) {
        <p class="muted" role="status">Проверяем приглашение…</p>
      }
      @if (error()) {
        <p class="notice error" role="alert">{{ error() }}</p>
        @if (!email()) {
          <a class="text-button" routerLink="/login">Перейти ко входу</a>
        }
      }
    </app-auth-layout>
  `,
})
export class InviteComponent {
  private readonly session = inject(SessionService);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';
  readonly email = signal('');
  readonly password = signal('');
  readonly validPassword = computed(() => Array.from(this.password()).length >= 12);
  readonly error = signal('');
  readonly busy = signal(false);

  constructor() {
    void this.session.invite(this.token).then(
      ({ email }) => this.email.set(email),
      (error: unknown) => this.error.set(appError(error).message),
    );
  }

  async submit(): Promise<void> {
    if (this.busy() || !this.email() || !this.validPassword()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.acceptInvite(this.token, this.password());
    } catch (error: unknown) {
      this.error.set(appError(error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
