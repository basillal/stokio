import { Component, EventEmitter, Input, Output, QueryList, ViewChildren } from '@angular/core';
import { StockAnalysis } from '../../../core/models/stock.models';
import {
  ChartInterval,
  TvChartPaneComponent,
  VisibleTimeWindow
} from '../../../features/scanner/components/tv-chart-pane/tv-chart-pane.component';

export interface ChartSymbolOption {
  label: string;
  symbol: string;
}

@Component({
  selector: 'app-multi-chart-workspace',
  templateUrl: './multi-chart-workspace.component.html',
  styleUrls: ['./multi-chart-workspace.component.scss']
})
export class MultiChartWorkspaceComponent {
  @Input() symbolOptions: ChartSymbolOption[] = [];
  @Input() activeSymbol = '^NSEI';
  @Input() stocks: StockAnalysis[] = [];
  @Input() defaultInterval: ChartInterval = '5m';
  @Input() normalHeight = 400;
  @Output() symbolChange = new EventEmitter<string>();

  @ViewChildren(TvChartPaneComponent) chartPanes!: QueryList<TvChartPaneComponent>;

  layoutMode: 'normal' | 'four' = 'normal';
  isFullscreen = false;
  syncZoom = false;

  singleInterval: ChartInterval = '5m';
  paneIntervals: ChartInterval[] = ['1m', '5m', '10m', '30m'];

  ngOnInit(): void {
    this.singleInterval = this.defaultInterval;
  }

  selectSymbol(sym: string): void {
    this.activeSymbol = sym;
    this.symbolChange.emit(sym);
  }

  setLayout(mode: 'normal' | 'four'): void {
    this.layoutMode = mode;
    if (mode === 'four') {
      this.isFullscreen = true;
    }
  }

  toggleFullscreen(): void {
    this.isFullscreen = !this.isFullscreen;
    if (!this.isFullscreen && this.layoutMode === 'four') {
      this.layoutMode = 'normal';
    }
  }

  toggleSyncZoom(): void {
    this.syncZoom = !this.syncZoom;
  }

  updatePaneInterval(index: number, tf: ChartInterval): void {
    this.paneIntervals[index] = tf;
  }

  onPaneRangeChanged(sourceIndex: number, range: VisibleTimeWindow): void {
    if (!this.syncZoom || !this.chartPanes) return;
    this.chartPanes.forEach((pane, idx) => {
      if (idx !== sourceIndex) {
        pane.syncTimeRange(range);
      }
    });
  }

  get activeStock(): StockAnalysis | null {
    return this.stocks.find((s) => s.symbol === this.activeSymbol) || null;
  }
}

