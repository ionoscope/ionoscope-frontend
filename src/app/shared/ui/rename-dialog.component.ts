import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';

export interface NameDialogData {
  title: string;
  name?: string;
  maxLength?: number;
}

@Component({
  selector: 'app-rename-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="confirm-dialog">
    <h2>{{ title }}</h2>
    <form (submit)="$event.preventDefault(); save()">
      <label class="ref-field-label"
        >Название<input
          #field
          [value]="name()"
          [maxLength]="maxLength"
          (input)="name.set(field.value)"
          required
      /></label>
      <div class="dialog-buttons">
        <button type="button" class="secondary-button" (click)="ref.close()">Отмена</button
        ><button class="primary-button" [disabled]="!name().trim()" type="submit">Сохранить</button>
      </div>
    </form>
  </section>`,
})
export class RenameDialogComponent {
  readonly ref = inject<DialogRef<string>>(DialogRef);
  private readonly data = inject<string | NameDialogData>(DIALOG_DATA);
  readonly title = typeof this.data === 'string' ? 'Переименовать запрос' : this.data.title;
  readonly maxLength = typeof this.data === 'string' ? 100 : (this.data.maxLength ?? 100);
  readonly name = signal(typeof this.data === 'string' ? this.data : (this.data.name ?? ''));
  save(): void {
    if (this.name().trim()) this.ref.close(this.name().trim());
  }
}
