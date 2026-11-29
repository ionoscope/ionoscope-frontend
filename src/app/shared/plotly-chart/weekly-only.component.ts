import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { WeeklyService } from '../../core/api/weekly.service';
import { ArchiveService } from '../../core/api/archive.service';
import { ObservationsService, ObservationHistory } from '../../core/api/observations.service';
import { WeeklyForecast, ForecastArchive, Role } from '../../core/api/api.models';
import { DatasetExplanationComponent } from '../ui/dataset-explanation.component';
import { PlotlyChartComponent } from './plotly-chart.component';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-weekly-only',
  imports: [PlotlyChartComponent, DatePipe, DecimalPipe, DatasetExplanationComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    ':host { display: block; font-size: 0.9375rem; } .secondary-button { font-size: inherit; }',
  ],
  template: `
    @if (loading()) {
      <p role="status">Загружаем доступные данные…</p>
    }
    @if (observations(); as history) {
      @if (latest(); as point) {
        <app-plotly-chart [observations]="history" [previousForecasts]="previous()" />
        <p class="chart-history-note">
          Последнее доступное измерение: <strong>{{ point.value | number: '1.2-3' }} МГц</strong> ·
          {{ point.observation_timestamp ?? point.t | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} UTC
          {{ point.observation_timestamp ? '' : '(начало интервала)' }}.
        </p>
        @if (periodMedian(); as median) {
          <p class="chart-history-note">
            Медиана измерений на графике — {{ median | number: '1.2-3' }} МГц. Последнее значение
            {{
              point.value === median
                ? 'совпадает с медианой'
                : point.value! < median
                  ? 'ниже медианы'
                  : 'выше медианы'
            }}.
          </p>
        }
        <p class="chart-history-note">
          Фактические данные; учитывайте дату измерения. Пропуски не заполняются прогнозом.
        </p>
        <details class="data-details">
          <summary>Таблица наблюдений</summary>
          <table>
            <thead>
              <tr>
                <th>Начало интервала, UTC</th>
                <th>foF2, МГц</th>
              </tr>
            </thead>
            <tbody>
              @for (row of history.observed; track row.t) {
                <tr>
                  <td>{{ row.t | date: 'dd.MM HH:mm' : 'UTC' }}</td>
                  <td>{{ row.value === null ? '—' : (row.value | number: '1.2-3') }}</td>
                </tr>
              }
            </tbody>
          </table>
        </details>
      } @else {
        <p class="chart-history-note">
          В доступной истории измерений за последние семь суток нет. Ниже показаны сохранённые
          расчёты, если они есть.
        </p>
      }
    }
    @if (observationError()) {
      <p class="notice warning">
        Не удалось обновить наблюдения. Ранее загруженные данные сохранены, если они есть.
      </p>
    }
    @if (observations() || observationError()) {
      <app-dataset-explanation
        [station]="station()"
        [role]="role()"
        kind="observations"
        title="Объяснение измерений"
        [revision]="latest()?.t ?? 'empty'"
      />
    }
    @if (lastForecast(); as forecast) {
      @defer (on viewport) {
        <app-dataset-explanation
          [station]="station()"
          [role]="role()"
          kind="archive"
          title="Объяснение сохранённых прогнозов"
          [revision]="forecast.forecast_id"
        />
      } @placeholder {
        <p class="chart-history-note">Объяснение сохранённых прогнозов</p>
      }
      <p class="chart-history-note">
        Последний сохранённый прогноз: {{ forecast.prediction | number: '1.2-3' }} МГц на
        {{ forecast.forecast_timestamp | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} UTC. Архивный расчёт;
        не является действующим прогнозом.
      </p>
    }
    @if (!lastForecast()) {
      @defer (on viewport) {
        <app-dataset-explanation
          [station]="station()"
          [role]="role()"
          kind="archive"
          title="Объяснение сохранённых прогнозов"
        />
      } @placeholder {
        <p class="chart-history-note">Объяснение сохранённых прогнозов</p>
      }
    }
    @if (!latest() && archive(); as history) {
      @if (history.items.length) {
        <h3>Архивные прогнозы и измерения для их проверки</h3>
        <p class="chart-history-note">
          Это архив за указанные на оси даты, а не текущие наблюдения.
        </p>
        <app-plotly-chart [comparison]="history" />
      }
    }

    <div class="section-heading">
      <p class="chart-history-note" role="status">
        Новый прогноз пока не получен. Проверяем автоматически раз в минуту; график обновится, когда
        он появится.
      </p>
      <button class="secondary-button" [disabled]="busy()" (click)="refreshForecast.emit()">
        Обновить прогноз
      </button>
    </div>
    @if (archiveError()) {
      <p class="chart-history-note">Не удалось обновить архив.</p>
    }
    @if (weekly(); as experiment) {
      @defer (on viewport) {
        <app-dataset-explanation
          [station]="station()"
          [role]="role()"
          kind="weekly"
          title="Объяснение недельного эксперимента"
          [revision]="experiment.generated_at"
        />
      } @placeholder {
        <p class="chart-history-note">Объяснение недельного эксперимента</p>
      }
      <h3>Недельный эксперимент</h3>
      @if (!experiment.worker_stale && !experiment.forecast_stale) {
        <app-plotly-chart [weekly]="experiment" />
      }
      <p class="chart-history-note">
        Расчёт {{ experiment.generated_at | date: 'dd.MM HH:mm' : 'UTC' }} UTC · покрытие входных
        суток {{ experiment.input_coverage_percent | number: '1.0-1' }}%.
      </p>
      @if (experiment.worker_stale || experiment.forecast_stale) {
        <p class="notice warning">Эксперимент не обновляется вовремя. Линия прогноза скрыта.</p>
      }
    } @else if (!loading()) {
      @defer (on viewport) {
        <app-dataset-explanation
          [station]="station()"
          [role]="role()"
          kind="weekly"
          title="Объяснение недельного эксперимента"
        />
      } @placeholder {
        <p class="chart-history-note">Объяснение недельного эксперимента</p>
      }
      <p class="chart-history-note">
        Недельный эксперимент пока недоступен. Наблюдения загружаются независимо.
      </p>
    }
  `,
})
export class WeeklyOnlyComponent {
  readonly station = input.required<string>();
  readonly role = input<Role>('geodesist');
  readonly busy = input(false);
  readonly refreshForecast = output<void>();
  readonly weekly = signal<WeeklyForecast | null>(null);
  readonly observations = signal<ObservationHistory | null>(null);
  readonly archive = signal<ForecastArchive | null>(null);
  readonly loading = signal(true);
  readonly observationError = signal(false);
  readonly archiveError = signal(false);
  readonly previous = computed(() =>
    (this.archive()?.items ?? []).filter((p) => p.source === 'api'),
  );
  readonly lastForecast = computed(
    () =>
      [...this.previous()]
        .filter((p) => p.forecast_timestamp !== null)
        .sort((a, b) => Date.parse(b.generated_at) - Date.parse(a.generated_at))[0],
  );
  readonly periodMedian = computed(() => {
    const values = (this.observations()?.observed ?? [])
      .map((p) => p.value)
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    if (!values.length) return null;
    const middle = Math.floor(values.length / 2);
    const upper = values[middle];
    if (upper === undefined) return null;
    if (values.length % 2) return upper;
    const lower = values[middle - 1];
    return lower === undefined ? null : (lower + upper) / 2;
  });
  readonly latest = computed(() =>
    [...(this.observations()?.observed ?? [])].reverse().find((p) => p.value !== null),
  );
  private readonly service = inject(WeeklyService);
  private readonly archives = inject(ArchiveService);
  private readonly facts = inject(ObservationsService);
  private readonly load = effect((onCleanup) => {
    const station = this.station();
    let stopped = false;
    let running = false;
    this.weekly.set(null);
    this.observations.set(null);
    this.archive.set(null);
    this.loading.set(true);
    this.observationError.set(false);
    this.archiveError.set(false);
    const refresh = async () => {
      if (running || environment.useMocks) {
        this.loading.set(false);
        return;
      }
      running = true;
      const end = new Date().toISOString();
      const start = new Date(Date.now() - 86400000).toISOString();
      await Promise.allSettled([
        this.facts
          .load(station)
          .then((value) => {
            if (!stopped) {
              this.observations.set(value);
              this.observationError.set(false);
            }
          })
          .catch(() => {
            if (!stopped) this.observationError.set(true);
          }),
        this.archives
          .load(station, start, end, 500)
          .then((value) => {
            if (!stopped) {
              this.archive.set(value);
              this.archiveError.set(false);
            }
          })
          .catch(() => {
            if (!stopped) this.archiveError.set(true);
          }),
        this.service
          .load(station)
          .then((value) => {
            if (!stopped) this.weekly.set(value);
          })
          .catch(() => {
            if (!stopped) this.weekly.set(null);
          }),
      ]);
      running = false;
      if (!stopped) this.loading.set(false);
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 60000);
    onCleanup(() => {
      stopped = true;
      clearInterval(timer);
    });
  });
}
