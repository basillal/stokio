import { Component, EventEmitter, Input, Output, QueryList, ViewChildren } from '@angular/core';
import { StockAnalysis } from '../../../core/models/stock.models';
import {
  ChartInterval,
  DrawItem,
  TvChartPaneComponent,
  VisibleTimeWindow
} from '../../../features/scanner/components/tv-chart-pane/tv-chart-pane.component';

export interface ChartSymbolOption {
  label: string;
  symbol: string;
}

const DRAWINGS_STORAGE_KEY = 'stokio_chart_drawings_v1';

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
  private drawingsBySymbol: Record<string, DrawItem[]> = this.loadSavedDrawings();

  ngOnInit(): void {
    this.singleInterval = this.defaultInterval;
  }

  private loadSavedDrawings(): Record<string, DrawItem[]> {
    try {
      const raw = localStorage.getItem(DRAWINGS_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  private saveDrawings(): void {
    try {
      localStorage.setItem(DRAWINGS_STORAGE_KEY, JSON.stringify(this.drawingsBySymbol));
    } catch {
      // Ignore quota errors
    }
  }

  selectSymbol(sym: string): void {
    this.activeSymbol = sym;
    this.symbolChange.emit(sym);
  }

  setLayout(mode: 'normal' | 'four'): void {
    this.layoutMode = mode;
  }

  openOnTradingView(): void {
    const indexMap: Record<string, string> = {
      '^NSEI': 'NSE:NIFTY',
      '^NSEBANK': 'NSE:BANKNIFTY',
      '^BSESN': 'BSE:SENSEX',
      'NIFTY_FIN_SERVICE.NS': 'NSE:CNXFINANCE',
      '^NSEMDCP50': 'NSE:MIDCPNIFTY',
      '^CNXIT': 'NSE:CNXIT'
    };
    const tvSym =
      indexMap[this.activeSymbol] ||
      (this.activeSymbol.endsWith('.NS')
        ? `NSE:${this.activeSymbol.replace('.NS', '')}`
        : this.activeSymbol);
    window.open(`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tvSym)}`, '_blank', 'noopener');
  }

  toggleFullscreen(): void {
    this.isFullscreen = !this.isFullscreen;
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

  get currentDrawings(): DrawItem[] {
    return this.drawingsBySymbol[this.activeSymbol] || [];
  }

  onDrawingsChanged(items: DrawItem[]): void {
    this.drawingsBySymbol[this.activeSymbol] = items.map((d) => ({ ...d, points: [...d.points] }));
    this.saveDrawings();
  }

  get activeStock(): StockAnalysis | null {
    return this.stocks.find((s) => s.symbol === this.activeSymbol) || null;
  }
}

