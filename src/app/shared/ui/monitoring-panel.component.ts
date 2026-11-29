import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';

interface Metric {
  status: string;
  value?: number;
  unit?: string;
  observed_at?: string;
  source_url: string;
  source_product_url?: string;
  link_count?: number;
  quality_flag?: number;
  warnings?: string[];
  license_url?: string;
}

export interface SpaceWeather {
  coordinate_basis?: string;
  coordinates?: { latitude: number; longitude: number };
  metrics: Record<string, Metric>;
  advisory_feed: { status: string };
  official_advisory_url: string;
  advisories: {
    issuer: string;
    issued_at: string;
    effect: string;
    status: string;
    source_url: string;
    raw: string;
  }[];
}

export interface PathCalculation {
  status: string;
  missing_inputs: string[];
  channels: {
    frequency_mhz: number;
    basic_muf_mhz: number;
    snr_db: number;
    basic_circuit_reliability_percent: number;
  }[];
  first_channel_in_monthly_scenario_mhz?: number;
}

@Component({
  selector: 'app-monitoring-panel',
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [
    'li { margin-block: .45rem; } pre { white-space: pre-wrap; overflow-wrap: anywhere; } th, td { padding: .3rem; text-align: start; }',
  ],
  template: `
    @if (weather(); as w) {
      <details>
        <summary>Текущий мониторинг ионосферы</summary>
        @if (w.coordinates; as c) {
          <p>
            Точка {{ w.coordinate_basis === 'task' ? 'задачи' : 'станции' }} ·
            {{ format(c.latitude) }}°, {{ format(c.longitude) }}°.
          </p>
        }
        <p class="small muted">
          Время указано для каждого источника. Для архива и недельного прогноза это отдельная сводка
          текущих условий.
        </p>
        <ul>
          @for (item of products; track item[0]) {
            @if (w.metrics[item[0]]; as m) {
              <li>
                <a
                  [href]="m.source_product_url || m.source_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  >{{ item[1] }}</a
                >
                @if (m.value !== null && m.value !== undefined) {
                  · <strong>{{ format(m.value) }} {{ m.unit }}</strong>
                }
                · {{ statuses[m.status] || m.status }}
                @if (m.observed_at) {
                  · {{ m.observed_at | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} UTC
                }
                @if (m.link_count !== null && m.link_count !== undefined) {
                  · GNSS-лучей в ячейке: {{ m.link_count }}
                }
                @if (m.quality_flag === 0) {
                  · фоновая модель без наблюдений в ячейке
                }
                @for (warning of m.warnings; track warning) {
                  <span> · {{ warning }}</span>
                }
                @if (m.license_url) {
                  · <a [href]="m.license_url">Условия DLR / IMPC</a>
                }
              </li>
            }
          }
        </ul>
        <details>
          <summary>Авиационные бюллетени космической погоды</summary>
          <p>
            Публичная лента NOAA · {{ statuses[w.advisory_feed.status] || w.advisory_feed.status }}.
            Применимость к маршруту требует проверки в официальном брифинге.
            <a [href]="w.official_advisory_url">Бюллетени FMI</a>
          </p>
          @for (a of w.advisories; track $index) {
            <details>
              <summary>
                {{ a.issuer }} · {{ a.effect }} · {{ statuses[a.status] || a.status }} ·
                {{ a.issued_at | date: 'dd.MM.yyyy HH:mm' : 'UTC' }} UTC
              </summary>
              <pre>{{ a.raw }}</pre>
              <a [href]="a.source_url">Исходный бюллетень</a>
            </details>
          }
        </details>
      </details>
    }
    @if (path(); as p) {
      <details open>
        <summary>Трасса КВ · месячный расчёт ITU-R P.533</summary>
        @if (p.status === 'available') {
          <table>
            <thead>
              <tr>
                <th>Канал, МГц</th>
                <th>Базовая MUF, МГц</th>
                <th>Сигнал/шум, дБ</th>
                <th>Надёжность, %</th>
              </tr>
            </thead>
            <tbody>
              @for (channel of p.channels; track $index) {
                <tr>
                  <td>{{ format(channel.frequency_mhz) }}</td>
                  <td>{{ format(channel.basic_muf_mhz) }}</td>
                  <td>{{ format(channel.snr_db) }}</td>
                  <td>{{ format(channel.basic_circuit_reliability_percent) }}</td>
                </tr>
              }
            </tbody>
          </table>
          @if (
            p.first_channel_in_monthly_scenario_mhz !== null &&
            p.first_channel_in_monthly_scenario_mhz !== undefined
          ) {
            <p>
              Первым по заданным критериям месяца и часа идёт канал
              {{ format(p.first_channel_in_monthly_scenario_mhz) }} МГц.
            </p>
          } @else {
            <p>Ни один из указанных каналов не достиг заданных критериев.</p>
          }
          <p class="small muted">
            Расчёт для изотропных антенн. Доступность канала в момент сеанса требует отдельной
            проверки.
          </p>
        } @else if (p.missing_inputs.length) {
          <p>Для расчёта укажите: {{ p.missing_inputs.join(', ') }}.</p>
        } @else {
          <p>Модуль P.533 пока не вернул расчёт для этой трассы.</p>
        }
      </details>
    }
  `,
})
export class MonitoringPanel {
  readonly weather = input<SpaceWeather>();
  readonly path = input<PathCalculation>();
  readonly products = [
    ['kp', 'Планетарный Kp · NOAA'],
    ['tec', 'Вертикальный TEC · GloTEC'],
    ['roti', 'ROTI · DLR / IMPC'],
    ['drap', 'Частота поглощения 1 дБ · D-RAP'],
    ['xray', 'Рентгеновский поток · GOES'],
    ['protons', 'Поток протонов · GOES'],
  ] as const;
  readonly statuses: Record<string, string> = {
    current: 'актуально',
    stale: 'устарело',
    invalid_time: 'некорректное время источника',
    no_coverage: 'нет измерений в этой ячейке',
    unavailable: 'источник недоступен',
    location_required: 'нужны координаты',
    ended: 'выпуск завершён',
    test: 'учебный выпуск',
    available: 'получены публикации',
    unparsed: 'формат публикации не распознан',
    empty: 'публикаций в ленте нет',
  };
  format(value: number): string {
    return Math.abs(value) > 0 && Math.abs(value) < 0.001
      ? value.toExponential(3)
      : value.toLocaleString('ru-RU', { maximumFractionDigits: 4 });
  }
}
