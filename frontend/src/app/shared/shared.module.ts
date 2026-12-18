import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { StockDetailModalComponent } from './components/stock-detail-modal/stock-detail-modal.component';
import { TvChartPaneComponent } from '../features/scanner/components/tv-chart-pane/tv-chart-pane.component';
import { MultiChartWorkspaceComponent } from './components/multi-chart-workspace/multi-chart-workspace.component';

@NgModule({
  declarations: [
    StockDetailModalComponent,
    TvChartPaneComponent,
    MultiChartWorkspaceComponent
  ],
  imports: [CommonModule, FormsModule],
  exports: [
    CommonModule,
    FormsModule,
    StockDetailModalComponent,
    TvChartPaneComponent,
    MultiChartWorkspaceComponent
  ]
})
export class SharedModule {}
