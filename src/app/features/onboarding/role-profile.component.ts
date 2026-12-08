import { Dialog } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  Component,
  OnChanges,
  OnInit,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { Role } from '../../core/api/api.models';
import { appError } from '../../core/api/errors';
import { PreferencesService, Preset, SavedPlace } from '../../core/api/preferences.service';
import { roleLabel } from '../../core/config/roles';
import { TaskProfile, emptyTaskProfile } from '../../state/task-context.store';
import { coordinateFields, pathFields, digitalFields } from '../../state/path-fields';
import { CatalogStore } from '../../state/catalog.store';
import { DatePickerComponent } from '../../shared/ui/date-picker.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../shared/ui/confirm-dialog.component';
import { NameDialogData, RenameDialogComponent } from '../../shared/ui/rename-dialog.component';
import { Point, PointPickerComponent } from './point-picker.component';

type PointTarget = 'main' | 'receiver';

const extraFields = [
  { key: 'base_length_km', label: 'Длина базы, км', min: 0, max: 20040, step: 'any' },
  { key: 'required_accuracy_m', label: 'Требуемая точность, м', min: 0, max: 10000, step: 'any' },
  { key: 'receiver_frequencies', label: 'Число частот приёмника', min: 1, max: 5, step: '1' },
  { key: 'satellites', label: 'Число спутников', min: 0, max: 200, step: '1' },
] as const;

const fieldLabels: Record<string, string> = {
  allowed_channels_mhz: 'Разрешённые каналы, МГц',
  session_time: 'Время задачи',
  ...Object.fromEntries(
    [...coordinateFields, ...pathFields, ...digitalFields, ...extraFields].map((field) => [
      field.key,
      field.label,
    ]),
  ),
};

function range(min: number, max: number, integer: boolean): string {
  const text = `Допустимо от ${min.toLocaleString('ru-RU')} до ${max.toLocaleString('ru-RU')}`;
  return integer ? text + ', целое число' : text;
}

function localDateTime(value: string | null): string {
  if (!value) return '';
  const time = new Date(value);
  return Number.isFinite(time.getTime())
    ? new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
    : '';
}

@Component({
  selector: 'app-role-profile',
  imports: [FormsModule, DatePickerComponent, PointPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './role-profile.component.html',
  styles: [
    `
      :host {
        display: block;
        font-size: 0.9375rem;
        line-height: 1.45;
      }
      #profile-heading {
        scroll-margin-top: 4rem;
      }
      .profile {
        border-top: 1px solid var(--border);
        margin-top: 1.5rem;
        padding-top: 1rem;
      }
      h2 {
        font-size: 1.0625rem;
      }
      input[aria-invalid='true'] {
        border-color: var(--danger);
      }
      .field-error {
        flex-basis: 100%;
        color: var(--danger);
        font-size: 0.8125rem;
      }
      label {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.75rem;
        margin: 0.75rem 0;
      }
      input,
      select {
        border: 1px solid var(--border, #ccc);
        border-radius: 0.5rem;
        padding: 0.5rem;
        background: var(--surface, transparent);
        color: inherit;
        max-width: 100%;
      }
      fieldset {
        min-width: 0;
      }
      summary {
        cursor: pointer;
      }
      .preset-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        align-items: center;
      }
    `,
  ],
})
export class RoleProfileComponent implements OnChanges, OnInit {
  private readonly preferences = inject(PreferencesService);
  private readonly dialog = inject(Dialog);
  readonly catalog = inject(CatalogStore);
  readonly role = input.required<Role>();
  readonly initial = input<TaskProfile>();
  readonly roleLabel = roleLabel;
  readonly coordinateFields = coordinateFields;
  readonly pathFields = pathFields;
  readonly digitalFields = digitalFields;
  readonly extraFields = extraFields;
  readonly draft = emptyTaskProfile();
  readonly places = signal<SavedPlace[]>([]);
  private readonly presets = signal<Preset[]>([]);
  readonly rolePresets = computed(() => this.presets().filter(({ role }) => role === this.role()));
  readonly presetId = signal('');
  readonly selectedPreset = computed(() =>
    this.rolePresets().find(({ id }) => id === this.presetId()),
  );
  readonly receiverName = signal('');
  readonly preferencesLoading = signal(false);
  readonly preferencesError = signal('');
  readonly mutationError = signal('');
  readonly mutationBusy = signal(false);
  readonly preferencesBusy = computed(() => this.preferencesLoading() || this.mutationBusy());
  readonly placeSaved = signal(false);
  channels = '';
  sessionLocal = '';
  sessionDate(): string {
    return this.sessionLocal.split('T')[0] ?? '';
  }
  sessionTime(): string {
    return this.sessionLocal.split('T')[1] ?? '';
  }
  setSessionDate(date: string): void {
    this.sessionLocal = date ? `${date}T${this.sessionTime() || '12:00'}` : '';
  }
  setSessionTime(time: string): void {
    if (!time) {
      this.sessionLocal = '';
      return;
    }
    const now = new Date();
    const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
    this.sessionLocal = `${this.sessionDate() || today}T${time}`;
  }
  readonly fieldErrors = signal<Record<string, string>>({});
  readonly channelsError = computed(() => 'allowed_channels_mhz' in this.fieldErrors());
  readonly invalidLabels = computed(() =>
    Object.keys(this.fieldErrors()).map((key) => fieldLabels[key] ?? key),
  );
  ngOnInit(): void {
    void this.loadPreferences();
  }
  ngOnChanges(): void {
    this.presetId.set('');
    this.fillProfile(this.initial() ?? {});
  }
  private fillProfile(value: Partial<TaskProfile>): void {
    const profile = { ...emptyTaskProfile(), ...structuredClone(value) };
    this.fieldErrors.set({});
    this.receiverName.set('');
    Object.assign(this.draft, profile);
    this.channels = profile.allowed_channels_mhz.join('; ');
    this.sessionLocal = localDateTime(profile.session_time);
  }
  async loadPreferences(): Promise<void> {
    if (this.preferencesBusy()) return;
    this.preferencesLoading.set(true);
    this.preferencesError.set('');
    const results = await Promise.allSettled([
      this.preferences.places().then((places) => this.places.set(places)),
      this.preferences.presets().then((presets) => this.presets.set(presets)),
    ]);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') this.preferencesError.set(appError(failed.reason).message);
    this.preferencesLoading.set(false);
  }
  pickPoint(target: PointTarget, point: Point): void {
    if (target === 'main') {
      this.draft.location = point.name;
      this.draft.latitude = point.latitude;
      this.draft.longitude = point.longitude;
    } else {
      this.draft.rx_latitude = point.latitude;
      this.draft.rx_longitude = point.longitude;
      this.receiverName.set(point.name);
    }
  }
  canSavePlace(target: PointTarget): boolean {
    return !this.preferencesBusy() && this.coordinates(target) !== null;
  }
  async namePlace(target: PointTarget): Promise<void> {
    const name = await this.askName({
      title: 'Сохранить место',
      name: (target === 'main' ? this.draft.location : this.receiverName()) ?? '',
      maxLength: 160,
    });
    if (name) await this.savePlace(target, name);
  }
  async savePlace(target: PointTarget, name: string): Promise<void> {
    const coords = this.coordinates(target);
    if (!coords || !name.trim()) return;
    this.placeSaved.set(false);
    await this.mutate(async () => {
      const place = await this.preferences.createPlace({
        name: name.trim(),
        ...coords,
        note: null,
      });
      this.places.update((places) => [...places, place]);
      this.placeSaved.set(true);
    });
  }
  private coordinates(target: PointTarget): Pick<Point, 'latitude' | 'longitude'> | null {
    const latitude = target === 'main' ? this.draft.latitude : this.draft.rx_latitude;
    const longitude = target === 'main' ? this.draft.longitude : this.draft.rx_longitude;
    return latitude != null &&
      longitude != null &&
      Number.isFinite(latitude) &&
      Math.abs(latitude) <= 90 &&
      Number.isFinite(longitude) &&
      Math.abs(longitude) <= 180
      ? { latitude, longitude }
      : null;
  }
  applyPreset(preset: Preset): void {
    if (preset.role === this.role()) this.fillProfile(preset.profile);
  }
  async savePreset(): Promise<void> {
    const profile = this.readProfile();
    if (!profile) return this.reveal();
    const role = this.role();
    const name = await this.askName({ title: 'Сохранить набор параметров' });
    if (!name) return;
    await this.mutate(async () => {
      const preset = await this.preferences.createPreset({ name, role, profile });
      this.presets.update((presets) => [...presets, preset]);
      if (role === this.role()) this.presetId.set(preset.id);
    });
  }
  async renamePreset(preset: Preset): Promise<void> {
    const name = await this.askName({ title: 'Переименовать набор параметров', name: preset.name });
    if (!name || name === preset.name) return;
    await this.mutate(async () => {
      const updated = await this.preferences.renamePreset(preset, name);
      this.presets.update((presets) =>
        presets.map((item) => (item.id === preset.id ? updated : item)),
      );
    });
  }
  async deletePreset(preset: Preset): Promise<void> {
    const ref = this.dialog.open<boolean, ConfirmDialogData>(ConfirmDialogComponent, {
      data: {
        title: 'Удалить набор параметров?',
        message: preset.name,
        action: 'Удалить',
      },
      ariaLabel: 'Удалить набор параметров',
      width: '420px',
      maxWidth: '92vw',
    });
    if (!(await firstValueFrom(ref.closed))) return;
    await this.mutate(async () => {
      await this.preferences.deletePreset(preset.id);
      this.presets.update((presets) => presets.filter(({ id }) => id !== preset.id));
      if (this.presetId() === preset.id) this.presetId.set('');
    });
  }
  private askName(data: NameDialogData): Promise<string | undefined> {
    return firstValueFrom(
      this.dialog.open<string, NameDialogData>(RenameDialogComponent, {
        data,
        ariaLabel: data.title,
        width: '420px',
        maxWidth: '92vw',
      }).closed,
    );
  }
  private async mutate(action: () => Promise<void>): Promise<void> {
    if (this.preferencesBusy()) return;
    this.mutationBusy.set(true);
    this.mutationError.set('');
    try {
      await action();
    } catch (error: unknown) {
      this.mutationError.set(appError(error).message);
    } finally {
      this.mutationBusy.set(false);
    }
  }
  forget(key: string): void {
    if (!(key in this.fieldErrors())) return;
    this.fieldErrors.update((errors) =>
      Object.fromEntries(Object.entries(errors).filter(([name]) => name !== key)),
    );
  }
  reveal(): void {
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLElement>('app-role-profile [aria-invalid="true"]');
      field?.closest('details')?.setAttribute('open', '');
      field?.scrollIntoView({ block: 'center' });
      field?.focus({ preventScroll: true });
    });
  }
  readProfile(): TaskProfile | null {
    const channels = this.channels.trim()
      ? this.channels
          .split(/[;\s]+/)
          .filter(Boolean)
          .map((v) => Number(v.replace(',', '.')))
      : [];
    const errors: Record<string, string> = {};
    if (channels.length > 100 || channels.some((v) => !Number.isFinite(v) || v < 1.6 || v > 30))
      errors['allowed_channels_mhz'] =
        'Укажите отдельные частоты от 1,6 до 30 МГц через точку с запятой, например 3,5; 7,1. Диапазоны вроде 2-7 не поддерживаются.';
    for (const field of [...coordinateFields, ...pathFields, ...digitalFields, ...extraFields]) {
      const value = this.draft[field.key];
      const integer = field.step === '1';
      const positive = field.key === 'required_accuracy_m';
      if (
        value != null &&
        (!Number.isFinite(value) ||
          value < field.min ||
          (positive && value <= 0) ||
          value > field.max ||
          (integer && !Number.isInteger(value)))
      )
        errors[field.key] = positive
          ? `Больше 0 и не более ${field.max.toLocaleString('ru-RU')}`
          : range(field.min, field.max, integer);
    }
    for (const [first, second] of [
      ['latitude', 'longitude'],
      ['rx_latitude', 'rx_longitude'],
    ] as const) {
      if (this.draft[first] == null && this.draft[second] != null)
        errors[first] = 'Укажите обе координаты точки';
      if (this.draft[second] == null && this.draft[first] != null)
        errors[second] = 'Укажите обе координаты точки';
    }
    if (this.sessionLocal && !Number.isFinite(Date.parse(this.sessionLocal)))
      errors['session_time'] = 'Укажите дату и время задачи заново';
    this.fieldErrors.set(errors);
    if (Object.keys(errors).length) return null;
    return {
      ...this.draft,
      allowed_channels_mhz: channels,
      session_time:
        this.sessionLocal === localDateTime(this.draft.session_time)
          ? this.draft.session_time
          : this.sessionLocal
            ? new Date(this.sessionLocal).toISOString()
            : null,
    };
  }
}
