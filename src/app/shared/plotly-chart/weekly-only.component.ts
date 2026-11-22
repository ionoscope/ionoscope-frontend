import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { WeeklyService } from '../../core/api/weekly.service';
import { ArchiveService } from '../../core/api/archive.service';
import { WeeklyForecast, ArchivedForecast } from '../../core/api/api.models';
import { PlotlyChartComponent } from './plotly-chart.component';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-weekly-only',
  imports: [PlotlyChartComponent, DatePipe, DecimalPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@if (weekly(); as experiment) {
    <h3>Недельный эксперимент · {{ station() }}</h3>
    <p class="chart-history-note">
      Текущий 15-минутный прогноз недоступен. Недельная модель работает отдельно; оранжевым показаны
      сохранённые прогнозы сервиса, если они есть.
    </p>
    <app-plotly-chart [weekly]="experiment" [previousForecasts]="previous()" />
    <p class="chart-history-note">
      Расчёт {{ experiment.generated_at | date: 'dd.MM HH:mm' : 'UTC' }} UTC · входные сутки:
      {{ experiment.input_coverage_percent | number: '1.0-1' }}% наблюдений. Обучение раз в 7 дней,
      обновление прогноза раз в сутки.
    </p>
    @if (experiment.worker_stale || experiment.forecast_stale) {
      <p class="notice warning">Эксперимент не обновляется вовремя. Линия прогноза скрыта.</p>
    }
    <div class="chart-metrics">
      @for (metric of experiment.metrics; track metric.horizon) {
        <span
          >{{ metric.horizon }}: {{ metric.count }}/{{ metric.due_count }} интервалов с фактом · MAE
          {{ metric.mae === null ? '—' : (metric.mae | number: '1.3-3') }} МГц</span
        >
      }
    </div>
    <p class="chart-history-note">
      Сравнение только с будущими фактическими измерениями. Горизонты моделей различаются. Полная
      проверка недели требует минимум 7 дней работы.
    </p>
  }`,
})
export class WeeklyOnlyComponent {
  readonly station = input.required<string>();
  readonly weekly = signal<WeeklyForecast | null>(null);
  readonly previous = signal<ArchivedForecast[]>([]);
  private readonly service = inject(WeeklyService);
  private readonly archive = inject(ArchiveService);
  private readonly load = effect((onCleanup) => {
    const station = this.station();
    let stopped = false;
    this.weekly.set(null);
    this.previous.set([]);
    const refresh = async () => {
      if (environment.useMocks) return;
      try {
        const result = await this.service.load(station);
        if (stopped) return;
        this.weekly.set(result);
        const end = new Date().toISOString();
        const start = new Date(Date.now() - 86400000).toISOString();
        try {
          const archive = await this.archive.load(station, start, end, 500);
          if (!stopped) {
            const points = archive.items.filter((p) => p.source === 'api');
            const latest = [...points].sort(
              (a, b) => Date.parse(b.generated_at) - Date.parse(a.generated_at),
            )[0];
            this.previous.set(
              points.filter(
                (p) => p.model === latest?.model && p.model_version === latest?.model_version,
              ),
            );
          }
        } catch {
          /* Missing production history never blocks the experiment. */
        }
      } catch {
        if (!stopped) this.weekly.set(null);
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    onCleanup(() => {
      stopped = true;
      clearInterval(timer);
    });
  });
}
