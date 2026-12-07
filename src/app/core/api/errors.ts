import { HttpErrorResponse } from '@angular/common/http';
import { AppError } from './api.models';
import { record } from './guards';

const messages: Record<string, string> = {
  invalid_credentials: 'Неверная электронная почта или пароль.',
  too_many_attempts: 'Слишком много попыток входа. Повторите позже.',
  unauthenticated: 'Сеанс завершён. Войдите снова.',
  invite_invalid: 'Приглашение недействительно, просрочено или уже использовано.',
  not_found: 'Сохранённая запись не найдена.',
  invalid_request: 'Проверьте введённые данные.',
  invalid_station: 'Станция не найдена. Выберите другую.',
  station_not_found: 'Станция не найдена. Выберите другую.',
  parameter_unavailable: 'Этот признак пока недоступен.',
  forecast_unavailable: 'Прогноз сейчас недоступен. Попробуйте позже.',
  insufficient_observations: 'Недостаточно свежих наблюдений на станции для прогноза.',
  forecast_expired: 'Прогноз устарел. Запросите новый.',
  explanation_unavailable: 'Не удалось получить объяснение.',
  station_inactive:
    'Для нового прогноза нет свежих измерений. Доступные наблюдения и архив можно просмотреть.',
  rate_limited: 'Слишком много запросов. Подождите немного и повторите попытку.',
};
export function appError(value: unknown): AppError {
  if (record(value) && typeof value['code'] === 'string' && typeof value['retryable'] === 'boolean')
    return fromCode(value['code']);
  const body: unknown = value instanceof HttpErrorResponse ? value.error : value;
  const code =
    record(body) && record(body['detail']) && typeof body['detail']['code'] === 'string'
      ? body['detail']['code']
      : 'upstream_error';
  return fromCode(code);
}
export function fromCode(code: string): AppError {
  return {
    code,
    message: messages[code] ?? 'Сервис временно недоступен. Повторите попытку.',
    retryable: ![
      'invalid_station',
      'station_not_found',
      'parameter_unavailable',
      'station_inactive',
      'invalid_request',
      'invalid_credentials',
      'unauthenticated',
      'invite_invalid',
      'not_found',
    ].includes(code),
  };
}
