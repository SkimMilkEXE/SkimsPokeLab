import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/teams/teams-page').then((m) => m.TeamsPage), title: "Skim's PokeLab" },
  { path: 'team/:id', loadComponent: () => import('./pages/team/team-page').then((m) => m.TeamPage), title: "Team - Skim's PokeLab" },
  { path: 'team/:id/analysis', loadComponent: () => import('./pages/analysis/analysis-page').then((m) => m.AnalysisPage), title: "Analysis - Skim's PokeLab" },
  { path: 'team/:id/calc', loadComponent: () => import('./pages/calc/calc-page').then((m) => m.CalcPage), title: "Damage calc - Skim's PokeLab" },
  { path: 'team/:id/threats', loadComponent: () => import('./pages/threats/threats-page').then((m) => m.ThreatsPage), title: "Threats - Skim's PokeLab" },
  { path: 'team/:id/sheet', loadComponent: () => import('./pages/sheet/sheet-page').then((m) => m.SheetPage), title: "Team sheet - Skim's PokeLab" },
  { path: 'team/:id/member/:slot', loadComponent: () => import('./pages/editor/editor-page').then((m) => m.EditorPage), title: "Editor - Skim's PokeLab" },
  { path: 'types', loadComponent: () => import('./pages/types/types-page').then((m) => m.TypesPage), title: "Type chart - Skim's PokeLab" },
  { path: 'coverage', loadComponent: () => import('./pages/coverage/coverage-page').then((m) => m.CoveragePage), title: "Coverage calc - Skim's PokeLab" },
  { path: 'nuzlocke', loadComponent: () => import('./pages/nuzlocke/runs-page').then((m) => m.RunsPage), title: "Nuzlocke - Skim's PokeLab" },
  { path: 'nuzlocke/:id', loadComponent: () => import('./pages/run/run-page').then((m) => m.RunPage), title: "Run - Skim's PokeLab" },
  { path: 'settings', loadComponent: () => import('./pages/settings/settings-page').then((m) => m.SettingsPage), title: "Settings - Skim's PokeLab" },
  { path: '**', redirectTo: '' },
];
