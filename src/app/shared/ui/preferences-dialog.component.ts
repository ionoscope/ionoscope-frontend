import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';
import { appError, fromCode } from '../../core/api/errors';
import {
  EMPTY_LLM_KEY_STATUS,
  LLM_KEY_PATTERN,
  LlmKeyStatus,
  LlmProvider,
  PreferencesService,
} from '../../core/api/preferences.service';
import { ConfirmDialogComponent, ConfirmDialogData } from './confirm-dialog.component';
import { AppearanceStore } from '../../state/appearance.store';
import { NoticeKind, NotificationStore } from '../../state/notification.store';
import { ThemeToggleComponent } from './theme-toggle.component';
import { IconComponent } from './icon.component';
@Component({
  selector: 'app-preferences-dialog',
  imports: [ThemeToggleComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    .llm-key-form {
      display: grid;
      gap: 12px;
      margin-top: 12px;
    }
    .llm-key-form label {
      display: grid;
      gap: 4px;
      font-size: 14px;
    }
    .llm-key-form input,
    .llm-key-form select {
      width: 100%;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
      color: var(--text);
      padding: 8px 12px;
    }
    .llm-key-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  `,
  template: `<section class="ref-preferences">
    <div class="dialog-heading">
      <h2>Настройки</h2>
      <button class="icon-button" aria-label="Закрыть настройки" (click)="ref.close()">
        <app-icon name="close" />
      </button>
    </div>
    <h3>Оформление</h3>
    <div class="preference-row">
      <div>
        <strong>Тёмная тема</strong>
        <p>Меняет оформление всего приложения</p>
      </div>
      <app-theme-toggle />
    </div>
    <fieldset class="preference-field">
      <legend>Размер текста</legend>
      <div class="ref-segments">
        @for (size of sizes; track size.value) {
          <button
            [class.selected]="appearance.size() === size.value"
            (click)="appearance.size.set(size.value)"
          >
            {{ size.label }}
          </button>
        }
      </div>
    </fieldset>
    <h3>Ключ языковой модели</h3>
    @if (keyStatus(); as status) {
      @if (!status.available) {
        <p class="muted small" role="status">{{ unavailableMessage }}</p>
      } @else {
        <p class="muted small" role="status">
          @if (status.configured && status.provider && !status.readable) {
            Сохранённый ключ {{ providerNames[status.provider] }} · …{{ status.last4 }} больше не
            читается сервером. Сохраните его заново или удалите.
          } @else if (status.configured && status.provider) {
            Сохранён ключ {{ providerNames[status.provider] }} · …{{ status.last4 }}
          } @else {
            Используется ключ сервера
          }
        </p>
        <form class="llm-key-form" (submit)="saveKey($event, keyInput, providerSelect.value)">
          <label>
            Провайдер
            <select #providerSelect [value]="status.provider ?? 'deepseek'" [disabled]="keyBusy()">
              <option value="deepseek">DeepSeek</option>
              <option value="polza">Polza</option>
            </select>
          </label>
          <label>
            API-ключ
            <input
              #keyInput
              type="password"
              autocomplete="new-password"
              required
              [disabled]="keyBusy()"
            />
          </label>
          <div class="llm-key-actions">
            <button class="primary-button" type="submit" [disabled]="keyBusy()">Сохранить</button>
            @if (status.configured) {
              <button
                class="secondary-button"
                type="button"
                [disabled]="keyBusy()"
                (click)="deleteKey()"
              >
                Удалить
              </button>
            }
          </div>
        </form>
      }
    } @else if (keyBusy()) {
      <p class="muted small" role="status">Загрузка настроек ключа…</p>
    }
    @if (keyError(); as message) {
      <p class="small" role="alert">{{ message }}</p>
    }
    <h3>Уведомления</h3>
    <p class="muted small">Настройки сохраняются в этом браузере.</p>
    <table class="notification-preferences">
      <thead>
        <tr>
          <th scope="col">Событие</th>
          <th scope="col">В приложении</th>
        </tr>
      </thead>
      <tbody>
        @for (item of events; track item.kind) {
          <tr>
            <th scope="row">{{ item.label }}</th>
            <td>
              <button
                role="switch"
                class="ref-switch"
                [attr.aria-checked]="notifications.preferences()[item.kind]"
                [attr.aria-label]="item.label + ': в приложении'"
                (click)="notifications.toggle(item.kind)"
              >
                <span></span>
              </button>
            </td>
          </tr>
        }
      </tbody>
    </table>
  </section>`,
})
export class PreferencesDialogComponent {
  readonly ref = inject(DialogRef);
  readonly appearance = inject(AppearanceStore);
  readonly notifications = inject(NotificationStore);
  private readonly preferences = inject(PreferencesService);
  private readonly dialog = inject(Dialog);
  readonly keyStatus = signal<LlmKeyStatus | null>(null);
  readonly keyError = signal('');
  readonly keyBusy = signal(false);
  readonly unavailableMessage = fromCode('personal_keys_unavailable').message;
  readonly providerNames: Record<LlmProvider, string> = { deepseek: 'DeepSeek', polza: 'Polza' };

  constructor() {
    void this.updateKeyStatus(() => this.preferences.llmKey());
  }

  saveKey(event: Event, input: HTMLInputElement, provider: string): void {
    event.preventDefault();
    if (this.keyBusy() || (provider !== 'deepseek' && provider !== 'polza')) return;
    const key = input.value.trim();
    if (!LLM_KEY_PATTERN.test(key)) {
      this.keyError.set('Введите от 20 до 512 символов латиницы, цифр или знаков без пробелов');
      return;
    }
    input.value = '';
    void this.updateKeyStatus(() => this.preferences.saveLlmKey(provider, key));
  }

  async deleteKey(): Promise<void> {
    if (this.keyBusy()) return;
    await this.updateKeyStatus(async () => {
      const data: ConfirmDialogData = {
        title: 'Удалить личный ключ?',
        message: 'Для следующих объяснений будет использоваться ключ сервера',
        action: 'Удалить',
      };
      const dialog = this.dialog.open<boolean, ConfirmDialogData>(ConfirmDialogComponent, {
        data,
        ariaLabel: data.title,
        width: '440px',
        maxWidth: '94vw',
      });
      if (!(await firstValueFrom(dialog.closed))) return this.keyStatus();
      await this.preferences.deleteLlmKey();
      return EMPTY_LLM_KEY_STATUS;
    });
  }

  private async updateKeyStatus(operation: () => Promise<LlmKeyStatus | null>): Promise<void> {
    this.keyBusy.set(true);
    this.keyError.set('');
    try {
      this.keyStatus.set(await operation());
    } catch (error: unknown) {
      const failure = appError(error);
      if (failure.code === 'personal_keys_unavailable') {
        this.keyStatus.set({ ...EMPTY_LLM_KEY_STATUS, available: false });
      } else {
        this.keyError.set(failure.message);
      }
    } finally {
      this.keyBusy.set(false);
    }
  }

  readonly sizes = [
    { value: 14, label: 'Мелкий' },
    { value: 16, label: 'Обычный' },
    { value: 18, label: 'Крупный' },
  ];
  readonly events: { kind: NoticeKind; label: string }[] = [
    { kind: 'forecast', label: 'Прогноз готов' },
    { kind: 'archive', label: 'Архив загружен' },
    { kind: 'error', label: 'Ошибки запросов' },
    { kind: 'system', label: 'Системные события' },
  ];
}
