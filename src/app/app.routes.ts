import { Routes } from '@angular/router';
import { authGuard, guestGuard, peekGuard } from './core/auth/auth.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'city' },
  {
    path: 'login',
    title: 'Entrar · RepoCity',
    canMatch: [guestGuard],
    loadComponent: () => import('./features/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'city',
    title: 'Cidade · RepoCity',
    canMatch: [authGuard],
    loadComponent: () => import('./features/city/city.page').then((m) => m.CityPage),
  },
  {
    path: 'espiar',
    title: 'Espiando a cidade · RepoCity',
    canMatch: [peekGuard],
    loadComponent: () => import('./features/city/city.page').then((m) => m.CityPage),
  },
  { path: '**', redirectTo: 'city' },
];
