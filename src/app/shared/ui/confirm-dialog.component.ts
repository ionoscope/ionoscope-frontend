import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';

export interface ConfirmDialogData {
  title: string;
  message: string;
  action: string;
}
@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    p {
      overflow-wrap: anywhere;
    }
    .dialog-buttons {
      flex-wrap: wrap;
    }
  `,
  template: `<section class="confirm-dialog">
    <h2>{{ data.title }}</h2>
    <p class="muted">
      {{ data.message }}
    </p>
    <div class="dialog-buttons">
      <button class="secondary-button" (click)="ref.close(false)">Отмена</button
      ><button class="primary-button danger-button" (click)="ref.close(true)">
        {{ data.action }}
      </button>
    </div>
  </section>`,
})
export class ConfirmDialogComponent {
  readonly ref = inject<DialogRef<boolean>>(DialogRef);
  readonly data = inject<ConfirmDialogData | null>(DIALOG_DATA, { optional: true }) ?? {
    title: 'Очистить историю?',
    message: 'Все сохранённые запросы в этом браузере будут удалены. Настройки выбора останутся.',
    action: 'Очистить',
  };
}
