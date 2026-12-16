import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { appError } from '../../core/api/errors';
import { SessionService } from '../../core/auth/session.service';
import { AuthLayoutComponent } from './auth-layout.component';

@Component({
  selector: 'app-guest-invite',
  imports: [AuthLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .primary-button {
      margin-top: 1rem;
    }
  `,
  template: `
    <app-auth-layout>
      <h1>Гостевой доступ</h1>
      <p class="muted">
        При входе вы получите свой гостевой профиль. Доступ завершится в срок, указанный
        администратором.
      </p>
      <button class="primary-button" type="button" [disabled]="busy()" (click)="enter()">
        Войти как гость
      </button>
      @if (error()) {
        <p class="notice error" role="alert">{{ error() }}</p>
      }
    </app-auth-layout>
  `,
})
export class GuestInviteComponent {
  private readonly session = inject(SessionService);
  private readonly token = inject(ActivatedRoute).snapshot.paramMap.get('token') ?? '';
  readonly busy = signal(false);
  readonly error = signal('');

  async enter(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.acceptGuestInvite(this.token);
    } catch (error: unknown) {
      this.error.set(appError(error).message);
    } finally {
      this.busy.set(false);
    }
  }
}
