import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';
import { appError } from '../../core/api/errors';

@Component({
  selector: 'app-account-controls',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.user(); as user) {
      @if (user.guest_expires_at) {
        <span class="muted">Гость</span>
      } @else {
        <span class="muted">{{ user.email }}</span>
        <a class="text-button" routerLink="/account">Сменить пароль</a>
      }
      @if (session.isAdmin()) {
        <nav aria-label="Администрирование">
          <a class="text-button" routerLink="/admin/users">Пользователи</a>
        </nav>
      }
      <button class="text-button" type="button" [disabled]="busy()" (click)="logout()">
        Выйти
      </button>
      @if (error()) {
        <span class="notice error" role="alert">{{ error() }}</span>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      column-gap: 0.5rem;
      font-size: 0.8125rem;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class AccountControlsComponent {
  readonly session = inject(SessionService);
  readonly busy = signal(false);
  readonly error = signal('');

  async logout(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.logout();
    } catch (error: unknown) {
      this.error.set(appError(error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
