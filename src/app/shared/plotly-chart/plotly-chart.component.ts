import { AppearanceStore } from '../../state/appearance.store';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { Data, Layout, Config } from 'plotly.js';
import {
  ForecastResponse,
  ForecastArchive,
  ArchivedForecast,
  WeeklyForecast,
} from '../../core/api/api.models';
import { comparisonTraces, observationEnd, plottedForecasts } from './comparison-series';
import { FONT_SANS } from '../../core/config/typography';
import { ObservationHistory } from '../../core/api/observations.service';
import { ThemeStore } from '../../state/theme.store';

type PlotlyModule = typeof import('plotly.js');
@Component({
  selector: 'app-plotly-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div
      #chart
      class="plotly-host"
      [class.fullscreen-chart]="fullscreen()"
      role="group"
      [attr.aria-label]="
        'График наблюдений и прогнозов станции ' +
        (forecast()?.station ?? comparison()?.station ?? '')
      "
    ></div>
    @if (error()) {
      <p class="error-text" role="alert">График не загрузился. Данные доступны в таблице ниже.</p>
    }`,
})
export class PlotlyChartComponent {
  readonly forecast = input<ForecastResponse | null>(null);
  readonly comparison = input<ForecastArchive | null>(null);
  readonly previousForecasts = input<ArchivedForecast[]>([]);
  readonly weekly = input<WeeklyForecast | null>(null);
  readonly observations = input<ObservationHistory | null>(null);
  readonly fullscreen = input(false);
  readonly error = signal(false);
  private readonly chart = viewChild<ElementRef<HTMLDivElement>>('chart');
  private readonly appearance = inject(AppearanceStore);
  private readonly theme = inject(ThemeStore);
  private readonly destroy = inject(DestroyRef);
  private plotly: PlotlyModule | undefined;
  private observer: ResizeObserver | undefined;
  private stopped = false;
  private rendering = false;
  private rerender = false;
  private readonly initialization = afterNextRender(() => {
    const host = this.chart()?.nativeElement;
    if (host) {
      this.observer = new ResizeObserver(() => {
        if (this.plotly && !this.stopped) void this.plotly.Plots.resize(host);
      });
      this.observer.observe(host);
    }
    this.destroy.onDestroy(() => {
      this.stopped = true;
      this.observer?.disconnect();
      if (host && this.plotly) this.plotly.purge(host);
    });
  });
  private readonly updates = effect(() => {
    this.forecast();
    this.comparison();
    this.previousForecasts();
    this.weekly();
    this.observations();
    this.theme.theme();
    this.appearance.size();
    this.fullscreen();
    this.chart();
    void this.render();
  });
  private async render(): Promise<void> {
    if (this.rendering) {
      this.rerender = true;
      return;
    }
    const host = this.chart()?.nativeElement;
    if (!host || this.stopped) return;
    this.rendering = true;
    try {
      this.plotly ??= (await import('plotly.js-basic-dist-min')).default;
      if (this.stopped) return;
      const f = this.forecast();
      const comparison = this.comparison();
      const weekly = this.weekly();
      const observations = this.observations();
      if (!f && !comparison && !weekly && !observations) return;
      const station =
        f?.station ?? comparison?.station ?? weekly?.station ?? observations?.station ?? '';
      const parameter = f?.parameter ?? 'foF2';
      const unit = f?.unit ?? comparison?.unit ?? 'MHz';
      const identity = comparison
        ? `${station}_${comparison.start}_${comparison.end}`
        : `${station}_${parameter}_live`;
      const style = getComputedStyle(document.documentElement);
      const token = (name: string) => style.getPropertyValue(name).trim();
      let data: Data[];
      if (observations) {
        data = [
          {
            type: 'scatter',
            mode: 'lines+markers',
            name: 'Наблюдения',
            x: observations.observed.map((p) => observationEnd(p, 15)),
            y: observations.observed.map((p) => p.value),
            connectgaps: false,
            line: { color: token('--chart-observed'), width: 2 },
            marker: { size: 4 },
          },
        ];
        const archived = plottedForecasts(this.previousForecasts()).filter(
          (p) => p.forecast_timestamp !== null,
        );
        if (archived.length)
          data.push({
            type: 'scatter',
            mode: 'markers',
            name: 'Архивные прогнозы · 15 минут',
            x: archived.map((p) => p.forecast_timestamp),
            y: archived.map((p) => p.prediction),
            marker: { color: token('--chart-forecast'), size: 6, symbol: 'diamond' },
            hovertemplate: '%{x|%d.%m.%Y %H:%M} UTC<br>%{y:.3f} МГц<extra>Архивный прогноз</extra>',
          });
      } else if (comparison) {
        data = comparisonTraces(comparison.items, {
          observed: token('--chart-observed'),
          forecast: token('--chart-forecast'),
        });
      } else if (f) {
        const observed = f.series.observed;
        const forecast = f.series.forecast;
        const last = [...observed].reverse().find((p) => p.value !== null);
        const hover = `%{x|%d.%m.%Y %H:%M} UTC<br>%{y:.3f} ${f.unit}<extra>%{fullData.name}</extra>`;
        data = [
          {
            type: 'scatter',
            mode: 'lines+markers',
            name: 'Наблюдения',
            x: observed.map((p) => observationEnd(p, f.series.step_minutes)),
            y: observed.map((p) => p.value),
            connectgaps: false,
            line: { color: token('--chart-observed'), width: 2 },
            marker: { size: 4 },
            hovertemplate: hover,
          },
        ];
        for (const p of forecast) {
          if (p.lower !== null && p.upper !== null)
            data.push({
              type: 'scatter',
              x: [p.t_start, p.t_end, p.t_end, p.t_start],
              y: [p.lower, p.lower, p.upper, p.upper],
              fill: 'toself',
              fillcolor: token('--chart-band'),
              line: { width: 0 },
              name: 'Интервал',
              hoverinfo: 'skip',
              showlegend: false,
            });
        }
        if (last && forecast.length)
          data.push({
            type: 'scatter',
            mode: 'lines',
            x: [observationEnd(last, f.series.step_minutes), ...forecast.map((p) => p.t_end)],
            y: [last.value, ...forecast.map((p) => p.value)],
            line: { color: token('--chart-forecast'), dash: 'dot', width: 2 },
            showlegend: false,
            hoverinfo: 'skip',
          });
        const production = plottedForecasts(
          this.previousForecasts().filter(
            (p) => p.source === 'api' && p.model === f.model && p.model_version === f.model_version,
          ),
        );
        const productionPoints = [
          ...production.flatMap((p) =>
            p.forecast_timestamp ? [{ t: p.forecast_timestamp, value: p.prediction }] : [],
          ),
          ...forecast.map((p) => ({ t: p.t_end, value: p.value })),
        ].sort((a, b) => Date.parse(a.t) - Date.parse(b.t));
        const px: (string | null)[] = [];
        const py: (number | null)[] = [];
        for (const p of productionPoints) {
          const previous = px[px.length - 1];
          if (previous && Date.parse(p.t) - Date.parse(previous) > 15 * 60000) {
            px.push(null);
            py.push(null);
          }
          px.push(p.t);
          py.push(p.value);
        }
        data.push({
          type: 'scatter',
          mode: 'lines+markers',
          name: 'Текущая модель · 15 минут',
          x: px,
          y: py,
          connectgaps: false,
          line: { color: token('--chart-forecast'), dash: 'dot', width: 2 },
          marker: { color: token('--chart-forecast'), size: 5, symbol: 'diamond' },
          hovertemplate: hover,
        });
        const weekly = this.weekly();
        if (weekly && !weekly.worker_stale && !weekly.forecast_stale) {
          data.push({
            type: 'scatter',
            mode: 'lines',
            name: 'Эксперимент · 7 суток',
            x: weekly.points.map((p) => p.target_end),
            y: weekly.points.map((p) => p.prediction),
            line: { color: token('--chart-experiment'), width: 2, dash: 'dash' },
            connectgaps: false,
            hovertemplate: hover,
          });
        }
      } else if (weekly) {
        const values = new Map(weekly.observed.map((p) => [Date.parse(p.t), p.value]));
        const end = Math.floor(Date.parse(weekly.updated_at) / (15 * 60000)) * 15 * 60000;
        const times = Array.from({ length: 96 }, (_, i) => end - (95 - i) * 15 * 60000);
        data = [
          {
            type: 'scatter',
            mode: 'lines+markers',
            name: 'Наблюдения',
            x: times.map((t) => new Date(t).toISOString()),
            y: times.map((t) => values.get(t) ?? null),
            connectgaps: false,
            line: { color: token('--chart-observed'), width: 2 },
          },
        ];
        data.push(
          ...comparisonTraces(
            this.previousForecasts(),
            {
              observed: token('--chart-observed'),
              forecast: token('--chart-forecast'),
            },
            false,
          ),
        );
        if (!weekly.worker_stale && !weekly.forecast_stale)
          data.push({
            type: 'scatter',
            mode: 'lines',
            name: 'Эксперимент · 7 суток',
            x: weekly.points.map((p) => p.target_end),
            y: weekly.points.map((p) => p.prediction),
            connectgaps: false,
            line: { color: token('--chart-experiment'), width: 2, dash: 'dash' },
          });
      } else return;
      const layout: Partial<Layout> = {
        autosize: true,
        paper_bgcolor: token('--surface'),
        plot_bgcolor: token('--surface'),
        font: {
          family: FONT_SANS,
          color: token('--text'),
          size: this.appearance.size() - 3,
        },
        margin: { l: 45, r: 22, t: 60, b: 55 },
        xaxis: {
          type: 'date',
          title: { text: 'Время, UTC', font: { size: this.appearance.size() - 4 } },
          tickformat: comparison || this.weekly() ? '%d.%m %H:%M' : '%H:%M',
          gridcolor: token('--chart-grid'),
          zeroline: false,
          automargin: true,
        },
        yaxis: {
          title: { text: `${parameter}, ${unit}` },
          gridcolor: token('--chart-grid'),
          zeroline: false,
          automargin: true,
        },
        legend: { orientation: 'h', y: 1.05, x: 0, font: { size: this.appearance.size() - 4 } },
        hovermode: 'closest',
        dragmode: 'zoom',
        uirevision: identity,
        transition: { duration: 0, easing: 'linear' },
      };
      const config: Partial<Config> = {
        responsive: true,
        displaylogo: false,
        displayModeBar: true,
        modeBarButtons: [['toImage'], ['zoom2d', 'pan2d'], ['resetScale2d']],
        toImageButtonOptions: {
          format: 'png',
          filename: `ionoscope_${station}_${parameter}`,
          scale: 2,
        },
        locale: 'ru',
        locales: {
          ru: {
            dictionary: {
              'Download plot as a PNG': 'Скачать PNG',
              Zoom: 'Масштаб',
              Pan: 'Перемещение',
              'Zoom in': 'Приблизить',
              'Zoom out': 'Отдалить',
              Autoscale: 'Автомасштаб',
              'Reset axes': 'Сбросить масштаб',
              'Double-click to zoom back out': 'Двойной щелчок для сброса масштаба',
            },
            format: {
              days: [
                'Воскресенье',
                'Понедельник',
                'Вторник',
                'Среда',
                'Четверг',
                'Пятница',
                'Суббота',
              ],
              shortDays: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
              months: [
                'Январь',
                'Февраль',
                'Март',
                'Апрель',
                'Май',
                'Июнь',
                'Июль',
                'Август',
                'Сентябрь',
                'Октябрь',
                'Ноябрь',
                'Декабрь',
              ],
              shortMonths: [
                'янв',
                'фев',
                'мар',
                'апр',
                'май',
                'июн',
                'июл',
                'авг',
                'сен',
                'окт',
                'ноя',
                'дек',
              ],
              decimal: ',',
              thousands: ' ',
            },
          },
        },
      };
      await this.plotly.react(host, data, layout, config);
      this.error.set(false);
    } catch {
      if (!this.stopped) this.error.set(true);
    } finally {
      this.rendering = false;
      if (this.rerender && !this.stopped) {
        this.rerender = false;
        void this.render();
      }
    }
  }
  async download(): Promise<void> {
    const host = this.chart()?.nativeElement;
    if (host && this.plotly) {
      const station = this.forecast()?.station ?? this.comparison()?.station ?? 'archive';
      const parameter = this.forecast()?.parameter ?? 'foF2';
      try {
        await this.plotly.downloadImage(host, {
          format: 'png',
          filename: `ionoscope_${station}_${parameter}`,
          width: 1400,
          height: 600,
          scale: 2,
        });
      } catch {
        this.error.set(true);
      }
    }
  }
}
