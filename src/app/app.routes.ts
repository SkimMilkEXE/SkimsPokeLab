import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/teams/teams-page').then((m) => m.TeamsPage), title: "Skim's PokeLab" },
  { path: '**', redirectTo: '' },
];
