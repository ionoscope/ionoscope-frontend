import { ChangeDetectionStrategy, Component, OnChanges, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Role } from '../../core/api/api.models';
import { roleLabel } from '../../core/config/roles';
import { TaskProfile, emptyTaskProfile } from '../../state/task-context.store';
import { coordinateFields, pathFields, digitalFields } from '../../state/path-fields';
import { DatePickerComponent } from '../../shared/ui/date-picker.component';

@Component({
  selector: 'app-role-profile',
  imports: [FormsModule, DatePickerComponent],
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
    `,
  ],
})
export class RoleProfileComponent implements OnChanges {
  readonly role = input.required<Role>();
  readonly initial = input<TaskProfile>();
  readonly roleLabel = roleLabel;
  readonly coordinateFields = coordinateFields;
  readonly pathFields = pathFields;
  readonly digitalFields = digitalFields;
  readonly draft = emptyTaskProfile();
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
  readonly profileError = signal(false);
  ngOnChanges(): void {
    const profile = this.initial() ?? emptyTaskProfile();
    this.profileError.set(false);
    Object.assign(this.draft, structuredClone(profile));
    this.channels = profile.allowed_channels_mhz.join('; ');
    const time = profile.session_time ? new Date(profile.session_time) : null;
    this.sessionLocal = time
      ? new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : '';
  }
  readProfile(): TaskProfile | null {
    const channels = this.channels.trim()
      ? this.channels
          .split(/[;\s]+/)
          .filter(Boolean)
          .map((v) => Number(v.replace(',', '.')))
      : [];
    if (channels.length > 100 || channels.some((v) => !Number.isFinite(v) || v < 1.6 || v > 30)) {
      this.profileError.set(true);
      return null;
    }
    const numeric: [number | null, number, number, boolean][] = [
      [this.draft.base_length_km, 0, 20040, false],
      [this.draft.required_accuracy_m, 0.000001, 10000, false],
      [this.draft.receiver_frequencies, 1, 5, true],
      [this.draft.satellites, 0, 200, true],
    ];
    for (const field of [...coordinateFields, ...pathFields, ...digitalFields]) {
      numeric.push([this.draft[field.key], field.min, field.max, field.step === '1']);
    }
    if (
      (this.draft.latitude == null) !== (this.draft.longitude == null) ||
      (this.draft.rx_latitude == null) !== (this.draft.rx_longitude == null) ||
      numeric.some(
        ([v, min, max, integer]) =>
          v != null &&
          (!Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))),
      ) ||
      (this.sessionLocal && !Number.isFinite(Date.parse(this.sessionLocal)))
    ) {
      this.profileError.set(true);
      return null;
    }
    this.profileError.set(false);
    return {
      ...this.draft,
      allowed_channels_mhz: channels,
      session_time: this.sessionLocal ? new Date(this.sessionLocal).toISOString() : null,
    };
  }
}
