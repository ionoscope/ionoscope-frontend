import { HttpErrorResponse, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { defer, delay, of, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { isRole, record } from '../core/api/guards';
import { MOCK_PARAMETERS, MOCK_STATIONS, mockForecast, mockMode } from './fixtures';
import { mockAccount } from './mock-account';

export const mockApiInterceptor: HttpInterceptorFn = (request, next) => {
  const api = environment.apiUrl;
  if (!environment.useMocks || !request.url.startsWith(api + '/')) return next(request);
  const path = request.url.slice(api.length);
  return defer(() => mockAccount(request, path)).pipe(
    switchMap((response) => {
      if (response) return of(response);
      if (request.method === 'GET' && path === '/forecast/history') return next(request);
      return mockForecastRequest(request);
    }),
  );
};

function mockForecastRequest(request: Parameters<HttpInterceptorFn>[0]) {
  if (request.url.endsWith('/forecast/stations'))
    return of(
      new HttpResponse({
        body: {
          stations:
            request.params.get('active_only') === 'true'
              ? MOCK_STATIONS.filter((station) => station.active)
              : MOCK_STATIONS,
        },
      }),
    ).pipe(delay(200));
  if (request.url.endsWith('/forecast/parameters'))
    return of(new HttpResponse({ body: MOCK_PARAMETERS })).pipe(delay(150));
  const body: unknown = request.body;
  if (
    request.method === 'POST' &&
    request.url.endsWith('/forecast') &&
    record(body) &&
    typeof body['station'] === 'string' &&
    typeof body['parameter'] === 'string' &&
    isRole(body['role'])
  ) {
    if (mockMode() === 'error')
      return throwError(
        () =>
          new HttpErrorResponse({
            status: 503,
            error: { detail: { code: 'forecast_unavailable', message: 'mock' } },
          }),
      ).pipe(delay(400));
    return of(
      new HttpResponse({
        body: mockForecast({
          station: body['station'],
          parameter: body['parameter'],
          role: body['role'],
        }),
      }),
    ).pipe(delay(650));
  }
  return throwError(
    () =>
      new HttpErrorResponse({
        status: 404,
        error: { detail: { code: 'station_not_found', message: 'mock' } },
      }),
  );
}
