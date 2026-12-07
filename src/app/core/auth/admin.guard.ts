import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionService } from './session.service';

export const requireAdmin: CanActivateFn = () =>
  inject(SessionService).isAdmin() || inject(Router).createUrlTree(['/']);
