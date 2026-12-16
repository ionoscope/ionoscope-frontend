import { HttpErrorResponse } from '@angular/common/http';
import { AppError } from './api.models';
import { record } from './guards';

const messages: Record<string, string> = {
  invalid_credentials: 'Неверная электронная почта или пароль.',
  too_many_attempts: 'Слишком много попыток входа. Повторите позже.',
  unauthenticated: 'Сеанс завершён. Войдите снова.',
  forbidden: 'Требуются права администратора.',
  conflict: 'Нельзя выполнить действие из-за текущего состояния учётной записи.',
  guest_deadline_expired: 'Укажите дату и время окончания доступа в будущем.',
  invite_invalid: 'Приглашение недействительно, просрочено или уже использовано.',
  not_found: 'Сохранённая запись не найдена.',
  invalid_request: 'Проверьте введённые данные.',
  invalid_station: 'Станция не найдена. Выберите другую.',
  station_not_found: 'Станция не найдена. Выберите другую.',
  parameter_unavailable: 'Этот признак пока недоступен.',
  forecast_unavailable: 'Прогноз сейчас недоступен. Попробуйте позже.',
  insufficient_observations: 'Недостаточно свежих наблюдений на станции для прогноза.',
  forecast_expired: 'Прогноз устарел. Запросите новый.',
  personal_keys_unavailable: 'Личные ключи языковой модели сейчас недоступны',
  personal_llm_key_rejected: 'Провайдер отклонил ваш личный ключ, проверьте его в «Настройках»',
  explanation_unavailable: 'Не удалось получить объяснение.',
  station_inactive:
    'Для нового прогноза нет свежих измерений. Доступные наблюдения и архив можно просмотреть.',
  rate_limited: 'Слишком много запросов. Подождите немного и повторите попытку.',
};
export function appError(value: unknown): AppError {
  if (record(value) && typeof value['code'] === 'string' && typeof value['retryable'] === 'boolean')
    return withStatus(value['code'], value['status']);
  const body: unknown = value instanceof HttpErrorResponse ? value.error : value;
  const code =
    record(body) && record(body['detail']) && typeof body['detail']['code'] === 'string'
      ? body['detail']['code']
      : 'upstream_error';
  return withStatus(code, value instanceof HttpErrorResponse ? value.status : undefined);
}
function withStatus(code: string, status: unknown): AppError {
  const error = fromCode(code);
  return typeof status === 'number' ? { ...error, status } : error;
}
export function fromCode(code: string): AppError {
  return {
    code,
    message: messages[code] ?? 'Сервис временно недоступен. Повторите попытку.',
    retryable: ![
      'personal_llm_key_rejected',
      'invalid_station',
      'station_not_found',
      'parameter_unavailable',
      'station_inactive',
      'invalid_request',
      'invalid_credentials',
      'unauthenticated',
      'forbidden',
      'conflict',
      'guest_deadline_expired',
      'invite_invalid',
      'not_found',
    ].includes(code),
  };
}
