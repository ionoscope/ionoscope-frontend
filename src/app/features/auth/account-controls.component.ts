import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SessionService } from '../../core/auth/session.service';

@Component({
  selector: 'app-account-controls',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.user(); as user) {
      @if (!user.guest_expires_at) {
        <span class="muted">{{ user.email }}</span>
        @if (session.isAdmin()) {
          <nav aria-label="Администрирование">
            <a class="text-button" routerLink="/admin/users">Пользователи</a>
          </nav>
        }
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
}
