import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { requireAdmin } from './core/auth/admin.guard';
import { requireSession } from './core/auth/session.guard';
import { SelectionStore } from './state/selection.store';

const selected: CanActivateFn = () =>
  inject(SelectionStore).value() !== null || inject(Router).createUrlTree(['/welcome']);
const unselected: CanActivateFn = (route) =>
  route.queryParamMap.get('edit') === 'true' ||
  inject(SelectionStore).value() === null ||
  inject(Router).createUrlTree(['/chat']);

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'invite/guest/:token',
    loadComponent: () =>
      import('./features/auth/guest-invite.component').then((m) => m.GuestInviteComponent),
  },
  {
    path: 'invite/:token',
    loadComponent: () => import('./features/auth/invite.component').then((m) => m.InviteComponent),
  },
  {
    path: '',
    canActivateChild: [requireSession],
    children: [
      {
        path: 'welcome',
        canActivate: [unselected],
        loadComponent: () =>
          import('./features/onboarding/onboarding.component').then((m) => m.OnboardingComponent),
      },
      {
        path: 'chat',
        canActivate: [selected],
        loadComponent: () => import('./features/chat/chat.component').then((m) => m.ChatComponent),
      },
      {
        path: 'account',
        loadComponent: () =>
          import('./features/auth/account.component').then((m) => m.AccountComponent),
      },
      {
        path: 'admin/users',
        canActivate: [requireAdmin],
        loadComponent: () =>
          import('./features/admin/users.component').then((m) => m.UsersComponent),
      },
      { path: '', pathMatch: 'full', redirectTo: 'chat' },
      {
        path: '**',
        loadComponent: () =>
          import('./features/chat/not-found.component').then((m) => m.NotFoundComponent),
      },
    ],
  },
];
