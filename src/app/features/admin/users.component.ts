import { DatePipe } from '@angular/common';
import { ChangePasswordComponent } from '../auth/change-password.component';
import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AdminUser, AdminUsersService, UserInvite } from '../../core/api/admin-users.service';
import { appError } from '../../core/api/errors';
import { SessionService } from '../../core/auth/session.service';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../shared/ui/confirm-dialog.component';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle.component';
import { DatePickerComponent } from '../../shared/ui/date-picker.component';

const protectedAdmin =
  'Нельзя отключить или лишить прав себя либо последнего активного администратора.';

@Component({
  selector: 'app-users',
  imports: [
    DatePipe,
    RouterLink,
    ThemeToggleComponent,
    ChangePasswordComponent,
    DatePickerComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="onboarding users-page" id="main-content">
      <header class="onboarding-header">
        <a class="text-button" routerLink="/">К прогнозу</a>
        <app-theme-toggle />
      </header>
      <h1>Пользователи</h1>
      @if (!isSelfInvite()) {
        <section class="users-panel"><app-change-password /></section>
      }

      <section class="users-panel" aria-labelledby="invite-heading">
        @if (isSelfInvite()) {
          <h2 id="invite-heading">Восстановить доступ</h2>
        } @else {
          <h2 id="invite-heading">Пригласить пользователя</h2>
          <form (submit)="$event.preventDefault(); invite(email, admin.checked)">
            <label class="ref-field-label">
              Электронная почта
              <input #email type="email" autocomplete="off" [disabled]="working()" required />
            </label>
            <label class="admin-checkbox">
              <input #admin type="checkbox" [disabled]="working()" /> Администратор
            </label>
            <button class="primary-button" type="submit" [disabled]="working()">
              Создать приглашение
            </button>
          </form>
          <div class="guest-invite-form">
            <button
              class="secondary-button"
              type="button"
              [disabled]="working()"
              [attr.aria-expanded]="guestFormOpen()"
              aria-controls="guest-profile-form"
              (click)="toggleGuestForm()"
            >
              Создать гостевой профиль
            </button>
            <form
              id="guest-profile-form"
              [hidden]="!guestFormOpen()"
              (submit)="$event.preventDefault(); inviteGuest(guestDeadlineValue())"
            >
              <label class="ref-field-label">
                Гостевой доступ до (местное время)
                <app-date-picker
                  label="Окончание гостевого доступа"
                  [value]="guestDate()"
                  [timeValue]="guestTime()"
                  [withTime]="true"
                  (valueChange)="guestDate.set($event)"
                  (timeChange)="guestTime.set($event)"
                />
              </label>
              <button class="primary-button" type="submit" [disabled]="working()">
                Создать гостевую ссылку
              </button>
            </form>
          </div>
        }
        @if (invitation(); as result) {
          <div class="invite-result">
            <label class="ref-field-label">
              @if (result.expires_at) {
                Гостевая ссылка
              } @else {
                Ссылка-приглашение для {{ result.email }}
              }
              <input #inviteLink type="text" [value]="result.invite_url" readonly />
            </label>
            <p class="muted">
              @if (isSelfInvite()) {
                Ваш сеанс завершён. Скопируйте ссылку, чтобы установить новый пароль.
              } @else if (result.expires_at) {
                По ссылке могут войти несколько гостей. Доступ до
                {{ result.expires_at | date: 'dd.MM.yyyy HH:mm' }} по вашему времени.
              } @else {
                Передайте ссылку пользователю. Письмо не отправляется.
              }
            </p>
            <button class="secondary-button" type="button" (click)="copy(result)">
              Копировать ссылку
            </button>
            <span class="muted" role="status">{{ copyStatus() }}</span>
          </div>
        }
      </section>

      @if (error()) {
        <p #operationError class="notice error" role="alert" tabindex="-1">{{ error() }}</p>
      }

      @if (!isSelfInvite()) {
        <section class="users-panel" aria-labelledby="list-heading" [attr.aria-busy]="loading()">
          <h2 id="list-heading">Список пользователей</h2>
          @if (loading()) {
            <p class="muted" role="status">Загружаем пользователей…</p>
          }
          @if (listError()) {
            <p class="notice error" role="alert">{{ listError() }}</p>
            <button
              class="secondary-button"
              type="button"
              [disabled]="working()"
              (click)="loadUsers()"
            >
              Обновить список
            </button>
          } @else if (!loading() && users().length === 0) {
            <p class="muted">Пользователей пока нет.</p>
          } @else {
            <ul class="user-list">
              @for (user of users(); track user.email) {
                <li class="user-row">
                  <div class="user-info">
                    <strong>{{ user.email }}</strong>
                    <div class="user-meta">
                      <span class="muted">{{
                        user.is_admin ? 'Администратор' : 'Пользователь'
                      }}</span>
                      <span class="badge">{{ statusLabels[user.status] }}</span>
                    </div>
                  </div>
                  <div
                    class="user-actions"
                    role="group"
                    [attr.aria-label]="'Действия для ' + user.email"
                  >
                    <button
                      class="secondary-button"
                      type="button"
                      [disabled]="working()"
                      (click)="reset(user)"
                    >
                      Новая ссылка
                    </button>
                    @if (user.status !== 'disabled') {
                      <button
                        class="secondary-button"
                        type="button"
                        [disabled]="working()"
                        (click)="disable(user)"
                      >
                        Отключить
                      </button>
                    }
                    <button
                      class="secondary-button"
                      type="button"
                      [disabled]="working()"
                      (click)="toggleAdmin(user)"
                    >
                      {{
                        user.is_admin
                          ? 'Отозвать права администратора'
                          : 'Назначить администратором'
                      }}
                    </button>
                  </div>
                </li>
              }
            </ul>
          }
        </section>
      }
    </main>
  `,
  styles: `
    .users-page {
      width: min(100%, 72rem);
      margin: 0 auto;
      gap: 1rem;
    }
    h1 {
      font-size: clamp(1.5rem, 4vw, 2rem);
      font-weight: 600;
    }
    h2 {
      font-size: 1.125rem;
      font-weight: 600;
    }
    .users-panel {
      min-width: 0;
      padding: clamp(0.875rem, 3vw, 1.5rem);
      border: 1px solid var(--border);
      border-radius: 16px;
      background: var(--surface);
    }
    .ref-field-label {
      width: min(100%, 32rem);
      overflow-wrap: anywhere;
    }
    .admin-checkbox {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-bottom: 1rem;
      width: fit-content;
    }
    .guest-invite-form {
      margin-top: 1rem;
      padding-top: 1rem;
      border-top: 1px solid var(--border);
    }
    .guest-invite-form form {
      margin-top: 0.75rem;
    }
    .invite-result {
      margin-top: 1rem;
      padding-top: 1rem;
      border-top: 1px solid var(--border);
    }
    .invite-result p {
      margin-bottom: 0.75rem;
    }
    .invite-result [role='status'] {
      display: block;
    }
    .user-list {
      padding: 0;
      margin: 0.75rem 0 0;
      list-style: none;
    }
    .user-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem;
      padding: 0.875rem 0;
      border-top: 1px solid var(--border);
    }
    .user-info {
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .user-meta,
    .user-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .user-meta {
      margin-top: 0.25rem;
    }
    button {
      max-width: 100%;
      white-space: normal;
    }
  `,
})
export class UsersComponent {
  private readonly api = inject(AdminUsersService);
  private readonly dialog = inject(Dialog);
  private readonly session = inject(SessionService);
  private readonly injector = inject(Injector);
  private readonly inviteLink = viewChild<ElementRef<HTMLInputElement>>('inviteLink');
  private readonly operationError = viewChild<ElementRef<HTMLElement>>('operationError');
  private confirming = false;
  readonly users = signal<AdminUser[]>([]);
  readonly loading = signal(false);
  private readonly busy = signal(false);
  readonly working = computed(() => this.busy() || this.loading());
  readonly listError = signal('');
  readonly error = signal('');
  readonly invitation = signal<UserInvite | null>(null);
  readonly isSelfInvite = signal(false);
  readonly copyStatus = signal('');
  readonly statusLabels = { active: 'Активен', invited: 'Приглашён', disabled: 'Отключён' };

  constructor() {
    void this.loadUsers();
  }

  async loadUsers(): Promise<void> {
    if (this.loading()) return;
    this.loading.set(true);
    this.listError.set('');
    try {
      this.users.set(await this.api.list());
    } catch (error: unknown) {
      this.listError.set(appError(error).message);
    } finally {
      this.loading.set(false);
    }
  }

  invite(email: HTMLInputElement, isAdmin: boolean): Promise<void> {
    return this.mutate(async () => {
      this.showInvite(await this.api.invite(email.value.trim(), isAdmin));
      email.form?.reset();
    });
  }

  readonly guestFormOpen = signal(false);
  readonly guestDate = signal('');
  readonly guestTime = signal('12:00');

  toggleGuestForm(): void {
    const open = !this.guestFormOpen();
    this.guestFormOpen.set(open);
    if (open) {
      const deadline = this.localGuestDeadline();
      this.guestDate.set(deadline.slice(0, 10));
      this.guestTime.set(deadline.slice(11, 16));
    }
  }

  inviteGuest(deadline: string): Promise<void> {
    const expiresAt = new Date(deadline);
    if (!(expiresAt.getTime() > Date.now())) {
      this.error.set('Укажите дату и время окончания доступа в будущем.');
      return Promise.resolve();
    }
    return this.mutate(async () => {
      const invite = await this.api.inviteGuest(expiresAt.toISOString());
      this.guestFormOpen.set(false);
      this.showInvite(invite);
    });
  }

  guestDeadlineValue(): string {
    return `${this.guestDate()}T${this.guestTime()}`;
  }

  private localGuestDeadline(): string {
    const inOneHour = new Date(Date.now() + 60 * 60 * 1000);
    const localTime = inOneHour.getTime() - inOneHour.getTimezoneOffset() * 60 * 1000;
    return new Date(localTime).toISOString().slice(0, 16);
  }

  reset({ email }: AdminUser): Promise<void> {
    return this.confirm(
      {
        title: 'Создать новую ссылку?',
        message: `Пользователю ${email} потребуется установить новый пароль. Его сеансы будут завершены.`,
        action: 'Создать ссылку',
      },
      async () => this.showInvite(await this.api.reset(email)),
    );
  }

  disable({ email }: AdminUser): Promise<void> {
    return this.confirm(
      {
        title: 'Отключить пользователя?',
        message: `Пользователь ${email} потеряет доступ. Его сеансы будут завершены.`,
        action: 'Отключить',
      },
      async () => {
        await this.api.disable(email);
        if (this.invitation()?.email === email) this.invitation.set(null);
      },
      protectedAdmin,
    );
  }

  toggleAdmin({ email, is_admin }: AdminUser): Promise<void> {
    return this.confirm(
      {
        title: is_admin ? 'Отозвать права администратора?' : 'Назначить администратором?',
        message: is_admin
          ? `Пользователь ${email} потеряет доступ к управлению пользователями.`
          : `Пользователь ${email} сможет управлять другими учётными записями.`,
        action: is_admin ? 'Отозвать права' : 'Назначить',
      },
      async () => {
        await this.api.setAdmin(email, !is_admin);
      },
      is_admin ? protectedAdmin : undefined,
    );
  }

  async copy(invite: UserInvite): Promise<void> {
    let status: string;
    try {
      await navigator.clipboard.writeText(invite.invite_url);
      status = 'Ссылка скопирована.';
    } catch {
      status = 'Не удалось скопировать ссылку. Выделите и скопируйте её вручную.';
    }
    if (this.invitation() === invite) this.copyStatus.set(status);
  }

  private async confirm(
    data: ConfirmDialogData,
    operation: () => Promise<void>,
    conflict?: string,
  ): Promise<void> {
    if (this.confirming || this.working()) return;
    this.confirming = true;
    try {
      const ref = this.dialog.open<boolean, ConfirmDialogData>(ConfirmDialogComponent, {
        data,
        ariaLabel: data.title,
        width: '440px',
        maxWidth: '94vw',
      });
      if (await firstValueFrom(ref.closed)) await this.mutate(operation, conflict);
    } finally {
      this.confirming = false;
    }
  }

  private async mutate(operation: () => Promise<void>, conflict?: string): Promise<void> {
    if (this.working() || this.isSelfInvite()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await operation();
      if (!this.isSelfInvite()) await this.loadUsers();
    } catch (error: unknown) {
      const failure = appError(error);
      let message = failure.message;
      if (failure.status === 422) message = 'Укажите корректный адрес электронной почты.';
      if (failure.code === 'conflict' && conflict) message = conflict;
      this.error.set(message);
      afterNextRender(() => this.operationError()?.nativeElement.focus(), {
        injector: this.injector,
      });
    } finally {
      this.busy.set(false);
    }
  }

  private showInvite(invite: UserInvite): void {
    if (invite.email && invite.email === this.session.user()?.email) {
      this.isSelfInvite.set(true);
      this.users.set([]);
      this.session.unauthorized(false);
    }
    this.invitation.set(invite);
    this.copyStatus.set('');
    afterNextRender(
      () => {
        const field = this.inviteLink()?.nativeElement;
        if (!field) return;
        field.focus();
        field.setSelectionRange(0, 0);
        field.scrollLeft = 0;
      },
      { injector: this.injector },
    );
  }
}
