import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { Injector, inject } from '@angular/core';
import { tap } from 'rxjs';
import { SESSION_GUARD_REQUEST, SessionService } from '../auth/session.service';

export const sessionInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith('/api/')) return next(request);
  const injector = inject(Injector);
  return next(request.clone({ withCredentials: true })).pipe(
    tap({
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && error.status === 401)
          injector.get(SessionService).unauthorized(!request.context.get(SESSION_GUARD_REQUEST));
      },
    }),
  );
};
