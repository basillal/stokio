import { NgModule } from '@angular/core';
import { SharedModule } from '../../shared/shared.module';
import { ScannerRoutingModule } from './scanner-routing.module';
import { ScannerComponent } from './scanner.component';
import { DeskDashboardComponent } from './pages/desk-dashboard/desk-dashboard.component';
import { DeskGraphsComponent } from './pages/desk-graphs/desk-graphs.component';
import { DeskReportsComponent } from './pages/desk-reports/desk-reports.component';
import { DeskAlgorithmComponent } from './pages/desk-algorithm/desk-algorithm.component';

@NgModule({
  declarations: [
    ScannerComponent,
    DeskDashboardComponent,
    DeskGraphsComponent,
    DeskReportsComponent,
    DeskAlgorithmComponent
  ],
  imports: [SharedModule, ScannerRoutingModule]
})
export class ScannerModule {}
