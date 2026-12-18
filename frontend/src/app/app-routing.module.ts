import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

const routes: Routes = [
  { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
  {
    path: 'dashboard',
    loadChildren: () =>
      import('./features/dashboard/dashboard.module').then((m) => m.DashboardModule)
  },
  {
    path: 'swing',
    data: { mode: 'swing' },
    loadChildren: () =>
      import('./features/scanner/scanner.module').then((m) => m.ScannerModule)
  },
  {
    path: 'intraday',
    data: { mode: 'intraday' },
    loadChildren: () =>
      import('./features/scanner/scanner.module').then((m) => m.ScannerModule)
  },
  {
    path: 'options',
    data: { mode: 'options' },
    loadChildren: () =>
      import('./features/scanner/scanner.module').then((m) => m.ScannerModule)
  },
  {
    path: 'scanner',
    loadChildren: () =>
      import('./features/scanner/scanner.module').then((m) => m.ScannerModule)
  },
  {
    path: 'watchlist',
    loadChildren: () =>
      import('./features/watchlist/watchlist.module').then((m) => m.WatchlistModule)
  },
  {
    path: 'regime',
    loadChildren: () =>
      import('./features/regime/regime.module').then((m) => m.RegimeModule)
  },
  { path: '**', redirectTo: 'dashboard' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes)],
  exports: [RouterModule]
})
export class AppRoutingModule {}
