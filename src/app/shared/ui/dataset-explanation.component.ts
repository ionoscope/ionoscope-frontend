import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { appError } from '../../core/api/errors';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TaskContextStore } from '../../state/task-context.store';
import { MonitoringPanel, SpaceWeather, PathCalculation } from './monitoring-panel.component';
import { Role } from '../../core/api/api.models';
import { environment } from '../../../environments/environment';

interface Explanation {
  meaning: string;
  source: 'deepseek' | 'template';
  provider: string | null;
  advice: {
    meaning: string;
    action: string;
    reason: string;
    verification: string;
    not_accounted_for: string[];
  } | null;
  context: {
    assumed_profile_fields?: string[];
    profile?: { communication_mode?: string; gnss_mode?: string; required_accuracy_m?: number };
    data_status: string;
    hf_outlook?: Explanation['context']['forecast_outlook'];
    forecast_outlook?: {
      selection: 'session' | 'next_interval' | 'past_session' | 'no_matching_interval';
      target_start?: string;
      target_end?: string;
      predicted_mhz?: number;
      observed_interval_mhz?: number;
      observed_at?: string;
      minutes_before_target_end?: number;
    };
    period_start?: string;
    period_end?: string;
    sample_count: number;
    generated_at?: string;
    minimum_mhz?: number;
    maximum_mhz?: number;
    last_value_mhz?: number;
    observed_period_median_mhz?: number;
    reference_median_mhz?: number;
    reference_samples?: number;
    deviation_percent?: number;
    trend_delta_mhz?: number;
    trend_kind?: string;
    missing_inputs?: string[];
    space_weather?: SpaceWeather;
    path_calculation?: PathCalculation;
  };
}
@Component({
  selector: 'app-dataset-explanation',
  imports: [DatePipe, DecimalPipe, MonitoringPanel],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    `
      :host {
        display: block;
        font-size: 0.9375rem;
        line-height: 1.45;
      }
      h3 {
        font-size: 1.0625rem;
      }
      h4 {
        margin-top: 1rem;
        margin-bottom: 0.25rem;
      }
      .llm-answer {
        margin-top: 12px;
        padding: 12px 16px;
        border-left: 3px solid #c46100;
        border-radius: 0 10px 10px 0;
        background: #fff8f0;
      }
      .llm-answer h4 {
        margin-top: 0;
        margin-bottom: 8px;
      }
      .llm-answer .explanation-text {
        margin: 0;
      }
      :host-context([data-theme='dark']) .llm-answer {
        background: #30271e;
        border-left-color: #ffad3d;
      }
    `,
  ],
  template: `<section class="explanation-block">
    <h3>{{ title() }}</h3>
    @if (loading()) {
      <p class="muted" role="status">Готовим объяснение…</p>
    }
    @if (result(); as value) {
      <details class="explanation-details">
        <summary>Данные и условия расчёта</summary>
        @if (value.context.assumed_profile_fields?.length) {
          <p role="note" class="small muted">
            Автоматически выбраны условные параметры для объяснения:
            @if (value.context.assumed_profile_fields.includes('communication_mode')) {
              связь NVIS;
            }
            @if (value.context.assumed_profile_fields.includes('gnss_mode')) {
              режим {{ value.context.profile?.gnss_mode }};
            }
            @if (value.context.assumed_profile_fields.includes('required_accuracy_m')) {
              требуемая точность {{ value.context.profile?.required_accuracy_m }} м;
            }
            это допущения для примера, а не ваши данные или подтверждённые характеристики
            оборудования. Изменить их можно в настройках роли.
          </p>
        }
        <app-monitoring-panel
          [weather]="value.context.space_weather"
          [path]="value.context.path_calculation"
        />
        @if (value.context.period_end) {
          <p class="small muted">
            Данные за {{ value.context.period_start | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} —
            {{ value.context.period_end | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} UTC.
          </p>
        }
        @if (value.context.generated_at) {
          <p class="small muted">
            Расчёт выпущен {{ value.context.generated_at | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} UTC.
          </p>
        }
        @if (value.context.forecast_outlook ?? value.context.hf_outlook; as hf) {
          @if (hf.predicted_mhz !== null && hf.predicted_mhz !== undefined) {
            <p>
              <strong>{{
                hf.selection === 'session' ? 'Интервал задачи' : 'Ближайший интервал'
              }}</strong>
              · {{ hf.target_start | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} —
              {{ hf.target_end | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} UTC · прогноз foF2
              {{ hf.predicted_mhz | number: '1.2-3' }} МГц.
            </p>
          } @else {
            <p>Действующего прогнозного интервала для выбранного времени в этом наборе нет.</p>
          }
          @if (hf.observed_interval_mhz !== null && hf.observed_interval_mhz !== undefined) {
            <p>
              Исходный интервал · foF2 {{ hf.observed_interval_mhz | number: '1.2-3' }} МГц.
              Последнее измерение интервала
              {{ hf.observed_at | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} UTC.
              @if (
                hf.minutes_before_target_end !== null && hf.minutes_before_target_end !== undefined
              ) {
                До конца прогнозного интервала —
                {{ hf.minutes_before_target_end | number: '1.0-2' }} мин.
              }
            </p>
          }
        }
        @if (
          value.context.sample_count &&
          value.context.minimum_mhz !== undefined &&
          value.context.maximum_mhz !== undefined
        ) {
          <p class="small muted">
            Точек: {{ value.context.sample_count }} · foF2:
            {{ value.context.minimum_mhz | number: '1.2-3' }}–{{
              value.context.maximum_mhz | number: '1.2-3'
            }}
            МГц.
          </p>
        }
        @if (value.context.data_status === 'historical' || value.context.data_status === 'stale') {
          <p class="small muted">
            Архивные или устаревшие данные: объяснение не описывает текущие условия.
          </p>
        }
        @if (value.context.last_value_mhz !== null && value.context.last_value_mhz !== undefined) {
          <p>
            <strong
              >{{ kind() === 'weekly' ? 'foF2 в конце недели' : 'foF2' }}:
              {{ value.context.last_value_mhz | number: '1.2-3' }} МГц.</strong
            >
            @if (
              value.context.observed_period_median_mhz !== null &&
              value.context.observed_period_median_mhz !== undefined
            ) {
              Медиана измерений за показанный период:
              {{ value.context.observed_period_median_mhz | number: '1.2-3' }} МГц.
            }
            @if (
              value.context.deviation_percent !== null &&
              value.context.deviation_percent !== undefined
            ) {
              Медиана за 30 суток для того же времени UTC:
              {{ value.context.reference_median_mhz | number: '1.2-3' }} МГц. Отклонение:
              {{ value.context.deviation_percent | number: '1.1-1' }}%.
            } @else {
              Отклонение от 30-суточной медианы не рассчитано: недостаточно сопоставимых наблюдений.
            }
            @if (
              value.context.trend_delta_mhz !== null && value.context.trend_delta_mhz !== undefined
            ) {
              Изменение между соседними измерениями:
              {{ value.context.trend_delta_mhz | number: '1.2-3' }} МГц.
            } @else {
              Тренд по этому набору не определён.
            }
          </p>
        }
      </details>
      <div class="llm-answer">
        <h4>Объяснение IonoScope · для вашей задачи</h4>
        @if (value.meaning.length > 360 && !expanded()) {
          <p class="explanation-text">{{ previewMeaning(value.meaning) }}</p>
        } @else {
          <p class="explanation-text">{{ value.meaning }}</p>
        }
        @if (value.meaning.length > 360) {
          <button
            type="button"
            class="text-button explanation-toggle"
            [attr.aria-expanded]="expanded()"
            (click)="expanded.set(!expanded())"
          >
            {{ expanded() ? 'Свернуть' : 'Читать полностью — включая ограничения' }}
          </button>
        }
      </div>
    }
    @if (error(); as message) {
      <p role="status">{{ message }}</p>
    }
    <button class="text-button" [disabled]="loading()" (click)="refresh()">
      Повторить объяснение
    </button>
  </section>`,
})
export class DatasetExplanationComponent {
  readonly station = input.required<string>();
  readonly role = input.required<Role>();
  readonly kind = input.required<'observations' | 'archive' | 'weekly' | 'forecast'>();
  readonly forecastId = input<string | null>(null);
  readonly revision = input('');
  readonly title = input('Объяснение данных');
  readonly result = signal<Explanation | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly expanded = signal(false);
  previewMeaning(text: string): string {
    const end = text.lastIndexOf(' ', 320);
    return text.slice(0, end > 0 ? end : 320) + '…';
  }
  private readonly retry = signal(0);
  private readonly http = inject(HttpClient);
  private readonly tasks = inject(TaskContextStore);
  refresh(): void {
    this.retry.update((v) => v + 1);
  }
  private readonly load = effect((onCleanup) => {
    const payload = {
      station: this.station(),
      role: this.role(),
      kind: this.kind(),
      forecast_id: this.forecastId(),
      profile: this.tasks.profiles()[this.role()] ?? {},
    };
    this.revision();
    this.retry();
    this.result.set(null);
    this.expanded.set(false);
    this.error.set('');
    this.loading.set(true);
    const request = this.http
      .post<Explanation>(`${environment.apiUrl}/explain/dataset`, payload)
      .subscribe({
        next: (value) => {
          this.result.set(value);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          const failure = appError(error);
          const personalKeyError =
            failure.code === 'personal_llm_key_rejected' ||
            failure.code === 'personal_keys_unavailable';
          this.error.set(
            personalKeyError
              ? failure.message
              : 'Объяснение временно недоступно. График остаётся доступен.',
          );
          this.loading.set(false);
        },
      });
    onCleanup(() => request.unsubscribe());
  });
}
