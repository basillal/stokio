import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { ScannerComponent } from './scanner.component';
import { DeskDashboardComponent } from './pages/desk-dashboard/desk-dashboard.component';
import { DeskGraphsComponent } from './pages/desk-graphs/desk-graphs.component';
import { DeskReportsComponent } from './pages/desk-reports/desk-reports.component';
import { DeskAlgorithmComponent } from './pages/desk-algorithm/desk-algorithm.component';

const routes: Routes = [
  { path: '', component: DeskDashboardComponent },
  { path: 'dashboard', component: DeskDashboardComponent },
  { path: 'scanner', component: ScannerComponent },
  { path: 'graphs', component: DeskGraphsComponent },
  { path: 'reports', component: DeskReportsComponent },
  { path: 'algorithm', component: DeskAlgorithmComponent }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class ScannerRoutingModule {}
