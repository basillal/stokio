gitimport {
  AfterViewInit,
    Component,
    ElementRef,
    EventEmitter,
    Input,
    OnChanges,
    OnDestroy,
    Output,
    SimpleChanges,
    ViewChild
} from '@angular/core';
import {
  CandlestickSeries,
  ColorType,
  createChart,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineStyle,
  Time,
  UTCTimestamp
} from 'lightweight-charts';
import { Subscription } from 'rxjs';
import { StockAnalysis } from '../../../../core/models/stock.models';
import { ScannerService } from '../../../../core/services/scanner.service';

export type ChartInterval = '1m' | '5m' | '10m' | '30m' | '1d';

export interface VisibleTimeWindow {
  from: number;
  to: number;
}

@Component({
  selector: 'app-tv-chart-pane',
  templateUrl: './tv-chart-pane.component.html',
  styleUrls: ['./tv-chart-pane.component.scss']
})
export class TvChartPaneComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() symbol = '^NSEI';
  @Input() interval: ChartInterval = '5m';
  @Input() stock: StockAnalysis | null = null;
  @Input() height = 340;
  @Input() fillContainer = false;
  @Input() compact = false;
  @Output() intervalChange = new EventEmitter<ChartInterval>();
  @Output() timeRangeChanged = new EventEmitter<VisibleTimeWindow>();

  @ViewChild('chartContainer', { static: true }) chartContainer!: ElementRef<HTMLDivElement>;

  intervals: ChartInterval[] = ['1m', '5m', '10m', '30m', '1d'];
  loading = false;
  errorMsg = '';

  private chart?: IChartApi;
  private candleSeries?: ISeriesApi<'Candlestick'>;
  private priceLines: IPriceLine[] = [];
  private resizeObserver?: ResizeObserver;
  private dataSub?: Subscription;
  private viewReady = false;
  private isApplyingExternalSync = false;

  constructor(private scannerService: ScannerService) { }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.initChart();
    this.loadCandles();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.viewReady) return;
    if ((changes['height'] || changes['fillContainer']) && this.chart) {
      const el = this.chartContainer.nativeElement;
      const h = this.fillContainer ? (el.clientHeight || this.height) : this.height;
      this.chart.applyOptions({ height: h });
    }
    if (changes['symbol'] || changes['interval']) {
      this.loadCandles();
    } else if (changes['stock']) {
      this.applyStrategyLines();
    }
  }

  ngOnDestroy(): void {
    this.dataSub?.unsubscribe();
    this.resizeObserver?.disconnect();
    this.chart?.remove();
  }

  setInterval(tf: ChartInterval): void {
    if (this.interval === tf) return;
    this.interval = tf;
    this.intervalChange.emit(tf);
    this.loadCandles();
  }

  syncTimeRange(range: VisibleTimeWindow): void {
    if (!this.chart || !range) return;
    try {
      this.isApplyingExternalSync = true;
      this.chart.timeScale().setVisibleRange({
        from: range.from as Time,
        to: range.to as Time
      });
    } catch {
      // Ignore if target timeframe has fewer bars or range is outside bounds
    } finally {
      setTimeout(() => {
        this.isApplyingExternalSync = false;
      }, 0);
    }
  }

  getIntervalLabel(tf: ChartInterval): string {
    switch (tf) {
      case '1m': return '1m';
      case '5m': return '5m';
      case '10m': return '10m';
      case '30m': return '30m';
      case '1d': return '1D';
    }
  }

  private initChart(): void {
    const el = this.chartContainer.nativeElement;
    const initH = this.fillContainer ? (el.clientHeight || this.height) : this.height;

    this.chart = createChart(el, {
      width: el.clientWidth || 500,
      height: initH,
      layout: {
        background: { type: ColorType.Solid, color: '#FFFFFF' },
        textColor: '#4B5563',
        fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
        fontSize: 10.5
      },
      grid: {
        vertLines: { color: '#F1F5F9' },
        horzLines: { color: '#F1F5F9' }
      },
      rightPriceScale: {
        borderColor: '#E5E7EB'
      },
      timeScale: {
        borderColor: '#E5E7EB',
        timeVisible: true,
        secondsVisible: false
      },
      crosshair: {
        vertLine: { color: '#94A3B8', width: 1, style: LineStyle.Dashed },
        horzLine: { color: '#94A3B8', width: 1, style: LineStyle.Dashed }
      }
    });

    this.candleSeries = this.chart.addSeries(CandlestickSeries, {
      upColor: '#16A34A',
      downColor: '#DC2626',
      borderUpColor: '#16A34A',
      borderDownColor: '#DC2626',
      wickUpColor: '#16A34A',
      wickDownColor: '#DC2626'
    });

    this.chart.timeScale().subscribeVisibleTimeRangeChange((range) => {
      if (this.isApplyingExternalSync || !range) return;
      const from = Number(range.from);
      const to = Number(range.to);
      if (Number.isFinite(from) && Number.isFinite(to)) {
        this.timeRangeChanged.emit({ from, to });
      }
    });

    this.resizeObserver = new ResizeObserver((entries) => {
      if (!this.chart || !entries.length) return;
      const { width, height } = entries[0].contentRect;
      if (width > 0) {
        const targetH = this.fillContainer && height > 0 ? height : this.height;
        this.chart.applyOptions({ width, height: targetH });
      }
    });
    this.resizeObserver.observe(el);
  }

  private loadCandles(): void {
    if (!this.symbol || !this.candleSeries) return;
    this.dataSub?.unsubscribe();
    this.loading = true;
    this.errorMsg = '';

    this.dataSub = this.scannerService.getSymbolHistory(this.symbol, this.interval).subscribe({
      next: (res) => {
        this.loading = false;
        const seen = new Set<number>();
        const bars = (res.candles || [])
          .filter((c) => c.time > 0 && !seen.has(c.time) && seen.add(c.time))
          .sort((a, b) => a.time - b.time)
          .map((c) => ({
            time: c.time as UTCTimestamp,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close
          }));
        if (!bars.length) {
          this.errorMsg = 'No candles returned for this timeframe.';
          return;
        }
        this.candleSeries?.setData(bars);
        this.applyStrategyLines();
        this.chart?.timeScale().fitContent();
      },
      error: (err) => {
        this.loading = false;
        this.errorMsg = err?.error?.detail || 'Unable to load candles.';
      }
    });
  }

  private applyStrategyLines(): void {
    if (!this.candleSeries) return;
    for (const pl of this.priceLines) {
      this.candleSeries.removePriceLine(pl);
    }
    this.priceLines = [];

    if (!this.stock) return;
    const s = this.stock;
    if (s.trade_levels.target_1 > 0) {
      this.priceLines.push(
        this.candleSeries.createPriceLine({
          price: s.trade_levels.target_1,
          color: '#16A34A',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'T1'
        })
      );
    }
    if (s.trade_levels.stop_loss > 0) {
      this.priceLines.push(
        this.candleSeries.createPriceLine({
          price: s.trade_levels.stop_loss,
          color: '#DC2626',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'SL'
        })
      );
    }
  }
}
