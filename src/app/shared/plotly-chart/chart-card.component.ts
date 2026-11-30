import { ActionMenuComponent, MenuAction } from '../ui/action-menu.component';
import { DatasetExplanationComponent } from '../ui/dataset-explanation.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import {
  ForecastResponse,
  ForecastArchive,
  ArchivedForecast,
  WeeklyForecast,
} from '../../core/api/api.models';
import { WeeklyService } from '../../core/api/weekly.service';
import { ArchiveService } from '../../core/api/archive.service';
import { comparisonMetrics, observationEnd } from './comparison-series';
import { environment } from '../../../environments/environment';
import { PlotlyChartComponent } from './plotly-chart.component';
import { IconComponent } from '../ui/icon.component';

@Component({
  selector: 'app-chart-dialog',
  imports: [PlotlyChartComponent, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<section class="chart-dialog">
    <div class="section-heading">
      <h2>{{ data.forecast?.station ?? data.comparison?.station }} · foF2</h2>
      <button class="icon-button" aria-label="Закрыть график" (click)="ref.close()">
        <app-icon name="close" />
      </button>
    </div>
    <app-plotly-chart
      [forecast]="data.forecast"
      [comparison]="data.comparison"
      [previousForecasts]="data.previous"
      [weekly]="data.weekly ?? null"
      [fullscreen]="true"
    />
  </section>`,
})
export class ChartDialogComponent {
  readonly data = inject<{
    forecast: ForecastResponse | null;
    comparison: ForecastArchive | null;
    previous: ArchivedForecast[];
    weekly?: WeeklyForecast | null;
  }>(DIALOG_DATA);
  readonly ref = inject(DialogRef);
}
@Component({
  selector: 'app-chart-card',
  imports: [
    PlotlyChartComponent,
    IconComponent,
    DecimalPipe,
    DatePipe,
    ActionMenuComponent,
    DatasetExplanationComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="section-heading">
      <h3>Наблюдения и две модели <span class="muted">UTC</span></h3>
      <div class="chart-actions">
        <button
          class="icon-button"
          aria-label="Скачать график PNG"
          title="Скачать PNG"
          (click)="download()"
        >
          <app-icon name="download" /></button
        ><button
          class="icon-button"
          aria-label="Развернуть график"
          title="Развернуть"
          (click)="expand()"
        >
          <app-icon name="expand" />
        </button>
        <app-action-menu
          [items]="actions"
          [vertical]="true"
          label="Действия с графиком"
          (selected)="$event === 'png' ? download() : expand()"
        />
      </div>
    </div>
    <app-action-menu
      [items]="actions"
      [context]="true"
      [showTrigger]="false"
      (selected)="$event === 'png' ? download() : expand()"
      ><app-plotly-chart
        [forecast]="forecast()"
        [previousForecasts]="previous()"
        [weekly]="weekly()"
    /></app-action-menu>
    <div class="chart-metrics" aria-label="Ошибки прошлых прогнозов в показанном периоде">
      <span
        >Старых прогнозов <strong>{{ metrics().count }}</strong></span
      ><span
        >С фактом <strong>{{ metrics().matched }}</strong></span
      ><span
        >MAE
        <strong>{{ metrics().mae === null ? '—' : (metrics().mae | number: '1.3-3') }}</strong>
        МГц</span
      ><span
        >RMSE
        <strong>{{ metrics().rmse === null ? '—' : (metrics().rmse | number: '1.3-3') }}</strong>
        МГц</span
      >
    </div>
    @if (note()) {
      <p class="chart-history-note">{{ note() }}</p>
    }
    <app-dataset-explanation
      [station]="forecast().station"
      [role]="forecast().role"
      kind="observations"
      [forecastId]="historical() ? forecast().forecast_id : null"
      title="Объяснение измерений"
      [revision]="forecast().source_timestamp"
    />
    @if (weekly(); as experiment) {
      @defer (on viewport) {
        <app-dataset-explanation
          [station]="forecast().station"
          [role]="forecast().role"
          kind="weekly"
          title="Объяснение недельного эксперимента"
          [revision]="experiment.generated_at"
        />
      } @placeholder {
        <p class="chart-history-note">Объяснение недельного эксперимента</p>
      }
      @if (experiment.worker_stale || experiment.forecast_stale) {
        <p class="notice warning">
          Эксперимент не обновляется вовремя. Линия недельного прогноза скрыта.
        </p>
      }
      <details class="model-details">
        <summary>Недельная модель: расчёт и точность</summary>
        <p class="chart-history-note">
          Экспериментальная модель: прогноз на 7 суток с шагом 15 минут. Обучена
          {{ experiment.trained_at | date: 'dd.MM HH:mm' : 'UTC' }} UTC · следующее обучение
          {{ experiment.next_training_at | date: 'dd.MM HH:mm' : 'UTC' }} UTC. Прогноз рассчитан
          {{ experiment.generated_at | date: 'dd.MM HH:mm' : 'UTC' }} UTC из последних доступных
          суток: покрытие {{ experiment.input_coverage_percent | number: '1.0-1' }}%.
        </p>
        <div class="chart-metrics" aria-label="Качество недельной модели по горизонту">
          @for (metric of experiment.metrics; track metric.horizon) {
            <span
              >{{ metric.horizon }}: {{ metric.count }}/{{ metric.due_count }} завершившихся
              интервалов с фактом · MAE
              {{ metric.mae === null ? '—' : (metric.mae | number: '1.3-3') }} МГц · RMSE
              {{ metric.rmse === null ? '—' : (metric.rmse | number: '1.3-3') }} МГц</span
            >
          }
        </div>
        <p class="chart-history-note">
          Считаются только прогнозы, сохранённые до начала интервала наблюдения. Ошибки недельной и
          текущей 15-минутной модели относятся к разным горизонтам. Автоматической замены модели
          нет. Для оценки всей недели нужно минимум 7 дней работы.
        </p>
      </details>
    } @else {
      @if (!historical()) {
        @defer (on viewport) {
          <app-dataset-explanation
            [station]="forecast().station"
            [role]="forecast().role"
            kind="weekly"
            title="Объяснение недельного эксперимента"
          />
        } @placeholder {
          <p class="chart-history-note">Объяснение недельного эксперимента</p>
        }
      }
      <p class="chart-history-note">{{ weeklyNote() }}</p>
    }
    <details class="model-details">
      <summary>Как читать график</summary>
      <p class="chart-history-note">
        Синий — наблюдения станции, оранжевый — текущая модель, фиолетовый — новая недельная модель.
        У текущей модели нет недельного прогноза: её линия содержит сохранённые расчёты на 15 минут.
        Точки совмещены по концу интервала. Недельный прогноз обновляется раз в сутки.
      </p>
    </details>`,
})
export class ChartCardComponent {
  readonly actions: MenuAction[] = [
    { id: 'png', label: 'Сохранить PNG', icon: 'download' },
    { id: 'expand', label: 'Развернуть график', icon: 'expand' },
  ];
  readonly forecast = input.required<ForecastResponse>();
  readonly historical = input(false);
  private readonly dialog = inject(Dialog);
  private readonly chart = viewChild(PlotlyChartComponent);
  private readonly archive = inject(ArchiveService);
  private readonly weeklyService = inject(WeeklyService);
  readonly weekly = signal<WeeklyForecast | null>(null);
  readonly weeklyNote = signal('Экспериментальная модель загружается…');
  private readonly loadingWeekly = effect((onCleanup) => {
    const station = this.forecast().station;
    const historical = this.historical();
    let cancelled = false;
    this.weekly.set(null);
    const load = async () => {
      if (historical) {
        this.weeklyNote.set(
          'Исторический запрос: новый недельный прогноз сюда не подставляется. Накопленные ошибки эксперимента доступны в новом запросе.',
        );
        return;
      }
      if (environment.useMocks) {
        this.weeklyNote.set('Недельная модель доступна в режиме реальных данных.');
        return;
      }
      try {
        const result = await this.weeklyService.load(station);
        if (!cancelled) this.weekly.set(result);
      } catch {
        if (!cancelled) {
          this.weekly.set(null);
          this.weeklyNote.set(
            'Недельная модель пока недоступна: требуется подготовка истории или запуск эксперимента.',
          );
        }
      }
    };
    void load();
    const timer = setInterval(() => void load(), 60000);
    onCleanup(() => {
      cancelled = true;
      clearInterval(timer);
    });
  });
  readonly previous = signal<ArchivedForecast[]>([]);
  readonly note = signal('');
  readonly metrics = computed(() => comparisonMetrics(this.previous()));
  private readonly loadingHistory = effect((onCleanup) => {
    const forecast = this.forecast();
    let cancelled = false;
    onCleanup(() => {
      cancelled = true;
    });
    this.previous.set([]);
    if (environment.useMocks) {
      this.note.set(
        'Текущий график демонстрационный. Реальные старые прогнозы и их ошибки доступны в «Архиве прогнозов».',
      );
      return;
    }
    const first = forecast.series.observed[0];
    if (!first || !forecast.forecast_timestamp) {
      this.note.set('Нет периода наблюдений для сравнения.');
      return;
    }
    const minTime = Date.parse(observationEnd(first, forecast.series.step_minutes));
    const maxTime = Date.parse(forecast.forecast_timestamp);
    const start = new Date(Date.parse(first.t) - 15 * 60_000).toISOString();
    this.note.set('Загружаем предыдущие прогнозы…');
    void this.archive
      .load(forecast.station, start, forecast.generated_at, 500)
      .then((archive) => {
        if (cancelled) return;
        const points = archive.items.filter(
          (item) =>
            item.forecast_id !== forecast.forecast_id &&
            item.source === 'api' &&
            item.parameter === forecast.parameter &&
            item.unit === forecast.unit &&
            item.forecast_timestamp !== null &&
            Date.parse(item.forecast_timestamp) >= minTime &&
            Date.parse(item.forecast_timestamp) <= maxTime &&
            Date.parse(item.generated_at) <= Date.parse(forecast.generated_at),
        );
        this.previous.set(points);
        this.note.set(
          !points.length
            ? 'В показанном периоде пока нет сохранённых старых прогнозов. Ошибку вычислить нельзя.'
            : archive.total > archive.items.length
              ? 'Показаны последние 500 расчётов этого периода.'
              : 'Метрики рассчитаны по точкам старых прогнозов с фактом в показанном периоде.',
        );
      })
      .catch(() => {
        if (!cancelled)
          this.note.set('Архив временно недоступен. Старые прогнозы и метрики не загружены.');
      });
  });
  download(): void {
    void this.chart()?.download();
  }
  expand(): void {
    this.dialog.open(ChartDialogComponent, {
      data: {
        forecast: this.forecast(),
        comparison: null,
        previous: this.previous(),
        weekly: this.weekly(),
      },
      width: '96vw',
      maxWidth: '1600px',
      height: '94dvh',
      ariaLabel: 'Полноэкранный график',
      panelClass: 'chart-dialog-panel',
    });
  }
}
