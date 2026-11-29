import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { roleLabel } from '../../core/config/roles';
import { Role } from '../../core/api/api.models';
import { DatasetExplanationComponent } from '../../shared/ui/dataset-explanation.component';
import { ForecastCard } from '../../state/history.store';
import { ChartCardComponent } from '../../shared/plotly-chart/chart-card.component';
import { WeeklyOnlyComponent } from '../../shared/plotly-chart/weekly-only.component';
import { DataTableComponent } from '../../shared/data-table/data-table.component';
import { IconComponent } from '../../shared/ui/icon.component';
@Component({
  selector: 'app-forecast-card',
  imports: [
    DatePipe,
    DecimalPipe,
    ChartCardComponent,
    WeeklyOnlyComponent,
    DataTableComponent,
    IconComponent,
    DatasetExplanationComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forecast-card.component.html',
})
export class ForecastCardComponent {
  readonly card = input.required<ForecastCard>();
  readonly role = input<Role>('geodesist');
  readonly historical = input(false);
  readonly busy = input(false);
  readonly refresh = output<void>();
  readonly explanationSaved = output<string>();
  readonly roleLabel = roleLabel;
  readonly now = signal(Date.now());
  private readonly destroy = inject(DestroyRef);
  readonly forecast = computed(() => this.card().forecast);
  readonly observationAge = computed(() => {
    const f = this.forecast();
    if (!f?.observation_timestamp) return null;
    const at = this.historical() ? Date.parse(f.generated_at) : this.now();
    return Math.max(0, (at - Date.parse(f.observation_timestamp)) / 60000);
  });
  readonly expired = computed(() => {
    const f = this.forecast();
    return (
      f !== null &&
      (f.freshness_status === 'expired' ||
        f.valid_until === null ||
        Date.parse(f.valid_until) <= this.now())
    );
  });
  readonly stale = computed(() => {
    const f = this.forecast();
    return (
      !this.expired() &&
      f !== null &&
      (f.freshness_status === 'stale' ||
        (f.stale_after !== null && Date.parse(f.stale_after) <= this.now()))
    );
  });
  private readonly clock = setInterval(() => this.now.set(Date.now()), 1000);
  private readonly retryClock = setInterval(() => {
    if (!this.historical() && !this.busy()) this.refresh.emit();
  }, 60000);
  private readonly cleanup = this.destroy.onDestroy(() => {
    clearInterval(this.clock);
    clearInterval(this.retryClock);
  });
  freshnessMessage(): string {
    const message = this.forecast()?.freshness_message;
    return message && /[а-яё]/iu.test(message)
      ? message
      : 'Наблюдения поступают с задержкой. Учитывайте свежесть данных.';
  }
  localTime(value: string | null): string {
    return value ? new Date(value).toLocaleString('ru-RU') + ' · местное время' : '';
  }
}
