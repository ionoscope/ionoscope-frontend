import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { StationInfo } from '../../core/api/api.models';
import { SavedPlace } from '../../core/api/preferences.service';

export type Point = Pick<SavedPlace, 'name' | 'latitude' | 'longitude'>;

@Component({
  selector: 'app-point-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="point-actions">
      <select #field [attr.aria-label]="label()" (change)="choose(field)">
        <option value="">{{ label() }}</option>
        @if (places().length) {
          <optgroup label="Мои места">
            @for (place of places(); track place.id) {
              <option [value]="'place:' + place.id">{{ place.name }}</option>
            }
          </optgroup>
        }
        @if (activeStations().length) {
          <optgroup label="Активные станции DIDBase">
            @for (station of activeStations(); track station.code) {
              <option [value]="'station:' + station.code">
                {{ station.name }} · {{ station.code }}
              </option>
            }
          </optgroup>
        }
      </select>
      <button class="text-button" type="button" [disabled]="!canSave()" (click)="save.emit()">
        Сохранить как место
      </button>
    </div>
  `,
  styles: `
    .point-actions {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    select {
      max-width: 100%;
      min-width: 0;
      color: inherit;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 0.5rem;
      padding: 0.5rem;
    }
  `,
})
export class PointPickerComponent {
  readonly label = input.required<string>();
  readonly places = input.required<SavedPlace[]>();
  readonly stations = input.required<StationInfo[]>();
  readonly canSave = input(false);
  readonly pick = output<Point>();
  readonly save = output<void>();
  readonly activeStations = computed(() =>
    this.stations().filter(
      (station) => station.active && station.lat != null && station.lon != null,
    ),
  );

  choose(field: HTMLSelectElement): void {
    const value = field.value;
    field.value = '';
    const place = this.places().find(({ id }) => value === 'place:' + id);
    if (place) {
      this.pick.emit(place);
      return;
    }
    const station = this.activeStations().find(({ code }) => value === 'station:' + code);
    if (station?.lat != null && station.lon != null)
      this.pick.emit({ name: station.name, latitude: station.lat, longitude: station.lon });
  }
}
