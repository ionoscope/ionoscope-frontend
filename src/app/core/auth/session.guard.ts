import { inject } from '@angular/core';
import { CanActivateChildFn } from '@angular/router';
import { SessionService } from './session.service';

export const requireSession: CanActivateChildFn = (_route, state) =>
  inject(SessionService).check(state.url);
