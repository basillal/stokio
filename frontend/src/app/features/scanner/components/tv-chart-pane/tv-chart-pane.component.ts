import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  IChartApi,
  IPriceLine,
  ISeriesApi,
  LineSeries,
  LineStyle,
  Time,
  UTCTimestamp
} from 'lightweight-charts';
import { Subscription } from 'rxjs';
import { StockAnalysis } from '../../../../core/models/stock.models';
import { CandlePoint, ScannerService } from '../../../../core/services/scanner.service';

export type ChartInterval = '1m' | '5m' | '10m' | '30m' | '1d';
export type ChartStyleType = 'candles' | 'hollow' | 'line' | 'area';
export type DrawTool =
  | 'cursor'
  | 'select'
  | 'eraser'
  | 'line'
  | 'hline'
  | 'vline'
  | 'ray'
  | 'fib'
  | 'long'
  | 'short'
  | 'rect'
  | 'pen'
  | 'highlighter'
  | 'text'
  | 'arrow'
  | 'ruler';

export interface VisibleTimeWindow {
  from: number;
  to: number;
}

export interface DrawPoint {
  nx: number;
  ny: number;
  time?: number | null;
  price?: number | null;
}

export interface DrawItem {
  type: Exclude<DrawTool, 'cursor'>;
  color: string;
  points: DrawPoint[];
  text?: string;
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
  @Input() sharedDrawings: DrawItem[] | null = null;
  @Output() intervalChange = new EventEmitter<ChartInterval>();
  @Output() timeRangeChanged = new EventEmitter<VisibleTimeWindow>();
  @Output() drawingsChange = new EventEmitter<DrawItem[]>();

  @ViewChild('chartContainer', { static: true }) chartContainer!: ElementRef<HTMLDivElement>;
  @ViewChild('drawCanvas', { static: true }) drawCanvas!: ElementRef<HTMLCanvasElement>;

  intervals: ChartInterval[] = ['1m', '5m', '10m', '30m', '1d'];
  loading = false;
  errorMsg = '';

  // Chart Style
  chartStyle: ChartStyleType = 'candles';
  styleMenuOpen = false;

  // Live OHLC readout
  ohlc: { o: number; h: number; l: number; c: number } | null = null;

  // Indicators dropdown & toggles
  indicatorsMenuOpen = false;
  indicatorSearch = '';
  showEma20 = false;
  showEma50 = false;
  showEma200 = false;
  showSma20 = false;
  showBB = false;
  showVwap = false;
  showSupertrend = false;
  showPivots = true;
  showPrevDayHL = true;
  showKeyLevels = true;
  showDaySeparators = true;
  showVolume = true;
  showTradeFlow = true;
  showBreakoutLines = true;
  showRsi = false;
  showMacd = false;
  noVolumeData = false;

  // Alert popover
  alertMenuOpen = false;
  alertPriceInput: number | null = null;
  activeAlertPrice: number | null = null;
  private alertLine?: IPriceLine;

  // Bar Replay
  replayActive = false;
  replayPlaying = false;
  replayIndex = 0;
  private replayTimer?: ReturnType<typeof setInterval>;

  // Left TradingView-style Drawing Tools
  drawTool: DrawTool = 'cursor';
  magnetEnabled = false;
  lockDrawings = false;
  hideDrawings = false;
  drawings: DrawItem[] = [];
  redoStack: DrawItem[] = [];
  selectedDrawingIndex: number | null = null;
  private activeDrawing: DrawItem | null = null;
  private isDrawing = false;
  private isDraggingSelected = false;
  private dragLastPos: { x: number; y: number } | null = null;
  private dragOriginPixels: { x: number; y: number }[] = [];
  private keydownHandler = (e: KeyboardEvent) => this.onKeyDown(e);

  // Inline text writer
  textPromptVisible = false;
  textPromptX = 0;
  textPromptY = 0;
  textPromptValue = '';

  private chart?: IChartApi;
  private candleSeries?: ISeriesApi<'Candlestick'>;
  private lineSeries?: ISeriesApi<'Line'>;
  private areaSeries?: ISeriesApi<'Area'>;

  private ema20Series?: ISeriesApi<'Line'>;
  private ema50Series?: ISeriesApi<'Line'>;
  private ema200Series?: ISeriesApi<'Line'>;
  private sma20Series?: ISeriesApi<'Line'>;
  private bbUpperSeries?: ISeriesApi<'Line'>;
  private bbLowerSeries?: ISeriesApi<'Line'>;
  private vwapSeries?: ISeriesApi<'Line'>;
  private supertrendSeries?: ISeriesApi<'Line'>;
  private volumeSeries?: ISeriesApi<'Histogram'>;
  private rsiSeries?: ISeriesApi<'Line'>;
  private macdSeries?: ISeriesApi<'Line'>;
  private macdSignalSeries?: ISeriesApi<'Line'>;

  private priceLines: IPriceLine[] = [];
  private indicatorPriceLines: IPriceLine[] = [];
  private rawCandles: CandlePoint[] = [];

  private resizeObserver?: ResizeObserver;
  private dataSub?: Subscription;
  private viewReady = false;
  private isApplyingExternalSync = false;
  private isPointerInside = false;
  private syncResetTimer?: ReturnType<typeof setTimeout>;
  private rafId: number | null = null;
  private lastOhlcEmitAt = 0;
  private chartAbort?: AbortController;
  private cachedDayBreaks: { index: number; label: string; width: number }[] = [];

  constructor(private scannerService: ScannerService, private ngZone: NgZone) {}

  ngAfterViewInit(): void {
    this.viewReady = true;
    if (this.sharedDrawings) {
      this.drawings = this.sharedDrawings.map((d) => ({ ...d, points: [...d.points] }));
    }
    this.initChart();
    this.syncCanvasSize();
    this.loadCandles();
    window.addEventListener('keydown', this.keydownHandler);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.viewReady) return;
    if ((changes['height'] || changes['fillContainer']) && this.chart) {
      const el = this.chartContainer.nativeElement;
      const h = this.fillContainer ? (el.clientHeight || this.height) : this.height;
      this.chart.applyOptions({ height: h });
      this.syncCanvasSize();
    }
    if (changes['symbol'] || changes['interval']) {
      this.stopReplay();
      this.loadCandles();
    } else if (changes['stock']) {
      this.applyStrategyLines();
    }
    if (changes['sharedDrawings'] && this.sharedDrawings) {
      this.drawings = this.sharedDrawings.map((d) => ({ ...d, points: [...d.points] }));
      if (this.selectedDrawingIndex !== null && this.selectedDrawingIndex >= this.drawings.length) {
        this.selectedDrawingIndex = null;
      }
      this.redrawCanvas();
    }
  }

  ngOnDestroy(): void {
    window.removeEventListener('keydown', this.keydownHandler);
    this.chartAbort?.abort();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopReplayTimer();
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

  setChartStyle(style: ChartStyleType): void {
    this.chartStyle = style;
    this.styleMenuOpen = false;
    this.renderMainSeries();
  }

  matchesSearch(label: string): boolean {
    const q = this.indicatorSearch.trim().toLowerCase();
    return !q || label.toLowerCase().includes(q);
  }

  toggleTradeFlow(): void {
    this.showTradeFlow = !this.showTradeFlow;
    this.redrawCanvas();
  }

  toggleBreakoutLines(): void {
    this.showBreakoutLines = !this.showBreakoutLines;
    this.redrawCanvas();
  }

  toggleKeyLevels(): void {
    this.showKeyLevels = !this.showKeyLevels;
    this.renderIndicators();
  }

  resetChartView(): void {
    if (!this.chart) return;
    this.chart.priceScale('right').applyOptions({ autoScale: true });
    this.chart.timeScale().fitContent();
    this.scheduleRedraw();
  }

  zoomChart(factor: number): void {
    if (!this.chart) return;
    const ts = this.chart.timeScale();
    const range = ts.getVisibleLogicalRange();
    if (!range) return;
    const span = range.to - range.from;
    const nextSpan = Math.max(8, Math.min(2000, span * factor));
    const right = range.to;
    ts.setVisibleLogicalRange({ from: right - nextSpan, to: right });
    this.scheduleRedraw();
  }

  toggleDaySeparators(): void {
    this.showDaySeparators = !this.showDaySeparators;
    this.redrawCanvas();
  }

  toggleIndicator(
    name: 'ema20' | 'ema50' | 'ema200' | 'sma20' | 'bb' | 'vwap' | 'supertrend' | 'pivots' | 'pdhl' | 'keyLevels' | 'daySep' | 'vol' | 'rsi' | 'macd'
  ): void {
    if (name === 'ema20') this.showEma20 = !this.showEma20;
    if (name === 'ema50') this.showEma50 = !this.showEma50;
    if (name === 'ema200') this.showEma200 = !this.showEma200;
    if (name === 'sma20') this.showSma20 = !this.showSma20;
    if (name === 'bb') this.showBB = !this.showBB;
    if (name === 'vwap') this.showVwap = !this.showVwap;
    if (name === 'supertrend') this.showSupertrend = !this.showSupertrend;
    if (name === 'pivots') this.showPivots = !this.showPivots;
    if (name === 'pdhl') this.showPrevDayHL = !this.showPrevDayHL;
    if (name === 'keyLevels') this.showKeyLevels = !this.showKeyLevels;
    if (name === 'daySep') {
      this.showDaySeparators = !this.showDaySeparators;
      this.redrawCanvas();
      return;
    }
    if (name === 'vol') this.showVolume = !this.showVolume;
    if (name === 'rsi') this.showRsi = !this.showRsi;
    if (name === 'macd') this.showMacd = !this.showMacd;
    this.renderIndicators();
  }

  get activeIndicatorCount(): number {
    return (
      (this.showEma20 ? 1 : 0) +
      (this.showEma50 ? 1 : 0) +
      (this.showEma200 ? 1 : 0) +
      (this.showSma20 ? 1 : 0) +
      (this.showBB ? 1 : 0) +
      (this.showVwap ? 1 : 0) +
      (this.showSupertrend ? 1 : 0) +
      (this.showPivots ? 1 : 0) +
      (this.showPrevDayHL ? 1 : 0) +
      (this.showKeyLevels ? 1 : 0) +
      (this.showDaySeparators ? 1 : 0) +
      (this.showVolume ? 1 : 0) +
      (this.showRsi ? 1 : 0) +
      (this.showMacd ? 1 : 0)
    );
  }

  // ---------- ALERT ----------
  toggleAlertMenu(): void {
    this.alertMenuOpen = !this.alertMenuOpen;
    this.indicatorsMenuOpen = false;
    this.styleMenuOpen = false;
    if (this.alertMenuOpen && this.rawCandles.length > 0 && this.alertPriceInput == null) {
      this.alertPriceInput = this.rawCandles[this.rawCandles.length - 1].close;
    }
  }

  setPriceAlert(): void {
    if (this.alertPriceInput == null || !this.candleSeries) return;
    this.clearPriceAlert();
    this.activeAlertPrice = this.alertPriceInput;
    this.alertLine = this.candleSeries.createPriceLine({
      price: this.activeAlertPrice,
      color: '#F59E0B',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: 'Alert'
    });
    this.alertMenuOpen = false;
  }

  clearPriceAlert(): void {
    if (this.alertLine && this.candleSeries) {
      this.candleSeries.removePriceLine(this.alertLine);
      this.alertLine = undefined;
    }
    this.activeAlertPrice = null;
    this.alertMenuOpen = false;
  }

  // ---------- BAR REPLAY ----------
  toggleReplay(): void {
    if (this.replayActive) {
      this.stopReplay();
    } else if (this.rawCandles.length > 15) {
      this.replayActive = true;
      this.replayPlaying = false;
      this.replayIndex = Math.max(10, Math.floor(this.rawCandles.length * 0.6));
      this.renderMainSeries();
      this.renderIndicators();
    }
  }

  stepReplay(): void {
    if (!this.replayActive) return;
    if (this.replayIndex < this.rawCandles.length) {
      this.replayIndex++;
      this.renderMainSeries();
      this.renderIndicators();
    } else {
      this.replayPlaying = false;
      this.stopReplayTimer();
    }
  }

  toggleReplayPlay(): void {
    if (!this.replayActive) return;
    this.replayPlaying = !this.replayPlaying;
    if (this.replayPlaying) {
      this.replayTimer = setInterval(() => this.stepReplay(), 450);
    } else {
      this.stopReplayTimer();
    }
  }

  stopReplay(): void {
    this.replayActive = false;
    this.replayPlaying = false;
    this.stopReplayTimer();
    if (this.rawCandles.length > 0) {
      this.renderMainSeries();
      this.renderIndicators();
    }
  }

  private stopReplayTimer(): void {
    if (this.replayTimer) {
      clearInterval(this.replayTimer);
      this.replayTimer = undefined;
    }
  }

  // ---------- DRAWING TOOLS ----------
  setDrawTool(tool: DrawTool): void {
    this.drawTool = tool;
    if (tool !== 'select') {
      this.selectedDrawingIndex = null;
      this.redrawCanvas();
    }
    this.textPromptVisible = false;
    this.indicatorsMenuOpen = false;
    this.styleMenuOpen = false;
    this.alertMenuOpen = false;
  }

  private onKeyDown(e: KeyboardEvent): void {
    if (this.textPromptVisible) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedDrawingIndex !== null && !this.lockDrawings) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      e.preventDefault();
      this.deleteSelectedDrawing();
    } else if (e.key === 'Escape') {
      this.selectedDrawingIndex = null;
      this.drawTool = 'cursor';
      this.redrawCanvas();
    }
  }

  deleteSelectedDrawing(): void {
    if (this.selectedDrawingIndex === null || this.lockDrawings) return;
    const removed = this.drawings.splice(this.selectedDrawingIndex, 1)[0];
    if (removed) this.redoStack.push(removed);
    this.selectedDrawingIndex = null;
    this.redrawCanvas();
    this.emitDrawings();
  }

  clearDrawings(): void {
    if (this.lockDrawings) return;
    if (this.selectedDrawingIndex !== null) {
      this.deleteSelectedDrawing();
      return;
    }
    this.drawings = [];
    this.redoStack = [];
    this.activeDrawing = null;
    this.textPromptVisible = false;
    this.redrawCanvas();
    this.emitDrawings();
  }

  private distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
    const l2 = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    if (l2 === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * (x2 - x1)), py - (y1 + t * (y2 - y1)));
  }

  private hitTestDrawings(x: number, y: number): number | null {
    const canvas = this.drawCanvas.nativeElement;
    for (let i = this.drawings.length - 1; i >= 0; i--) {
      const item = this.drawings[i];
      const pts = item.points.map((p) => this.toPixelPoint(p));
      if (!pts.length) continue;

      if (item.type === 'hline' && Math.abs(y - pts[0].y) <= 8) return i;
      if (item.type === 'vline' && Math.abs(x - pts[0].x) <= 8) return i;
      if (item.type === 'text') {
        if (x >= pts[0].x - 6 && x <= pts[0].x + 140 && y >= pts[0].y - 18 && y <= pts[0].y + 8) return i;
      }
      if ((item.type === 'line' || item.type === 'ray' || item.type === 'arrow') && pts.length >= 2) {
        let endX = pts[1].x;
        let endY = pts[1].y;
        if (item.type === 'ray') {
          const dx = pts[1].x - pts[0].x;
          const dy = pts[1].y - pts[0].y;
          const scale = dx !== 0 ? (canvas.width - pts[0].x) / dx : 1;
          endX = pts[0].x + dx * Math.max(1, scale);
          endY = pts[0].y + dy * Math.max(1, scale);
        }
        if (this.distToSegment(x, y, pts[0].x, pts[0].y, endX, endY) <= 10) return i;
      }
      if ((item.type === 'rect' || item.type === 'ruler' || item.type === 'fib' || item.type === 'long' || item.type === 'short') && pts.length >= 2) {
        const minX = Math.min(pts[0].x, pts[1].x) - 6;
        const maxX = Math.max(pts[0].x, pts[1].x) + 6;
        const minY = Math.min(pts[0].y, pts[1].y) - 6;
        const maxY = Math.max(pts[0].y, pts[1].y) + 6;
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) return i;
      }
      if ((item.type === 'pen' || item.type === 'highlighter') && pts.length >= 2) {
        for (let j = 1; j < pts.length; j++) {
          if (this.distToSegment(x, y, pts[j - 1].x, pts[j - 1].y, pts[j].x, pts[j].y) <= 10) return i;
        }
      }
    }
    return null;
  }

  toggleMagnet(): void {
    this.magnetEnabled = !this.magnetEnabled;
  }

  toggleLockDrawings(): void {
    this.lockDrawings = !this.lockDrawings;
    if (this.lockDrawings) {
      this.drawTool = 'cursor';
    }
  }

  toggleHideDrawings(): void {
    this.hideDrawings = !this.hideDrawings;
    this.redrawCanvas();
  }

  private emitDrawings(): void {
    this.drawingsChange.emit(this.drawings.map((d) => ({ ...d, points: [...d.points] })));
  }

  undoDrawing(): void {
    if (this.lockDrawings) return;
    const last = this.drawings.pop();
    if (last) {
      this.redoStack.push(last);
      this.redrawCanvas();
      this.emitDrawings();
    }
  }

  redoDrawing(): void {
    if (this.lockDrawings) return;
    const item = this.redoStack.pop();
    if (item) {
      this.drawings.push(item);
      this.redrawCanvas();
      this.emitDrawings();
    }
  }

  // handled in deleteSelectedDrawing / clearDrawings above

  private getIntervalSeconds(): number {
    switch (this.interval) {
      case '1m': return 60;
      case '5m': return 300;
      case '10m': return 600;
      case '30m': return 1800;
      case '1d': return 86400;
    }
  }

  private toDrawPoint(x: number, y: number, skipSnap = false): DrawPoint {
    const canvas = this.drawCanvas.nativeElement;
    const w = canvas.width || 1;
    const h = canvas.height || 1;
    const snapped = skipSnap ? { x, y } : this.snapPoint(x, y);
    const price = this.candleSeries?.coordinateToPrice(snapped.y);
    const rawTime = this.chart?.timeScale().coordinateToTime(snapped.x);
    let time: number | null = typeof rawTime === 'number' ? rawTime : null;

    if (time === null && this.chart) {
      const list = this.getActiveCandles();
      const logical = this.chart.timeScale().coordinateToLogical(snapped.x);
      if (logical != null && list.length > 0) {
        const idx = Number(logical);
        if (idx >= list.length - 1) {
          time = list[list.length - 1].time + Math.round(idx - (list.length - 1)) * this.getIntervalSeconds();
        } else if (idx <= 0) {
          time = list[0].time + Math.round(idx) * this.getIntervalSeconds();
        }
      }
    }

    return {
      nx: snapped.x / w,
      ny: snapped.y / h,
      time,
      price: price != null ? Number(price) : null
    };
  }

  private findNearestCandleTime(targetTime: number): number | null {
    const list = this.getActiveCandles();
    if (!list.length) return null;
    let lo = 0;
    let hi = list.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (list[mid].time <= targetTime) lo = mid;
      else hi = mid - 1;
    }
    return list[lo].time;
  }

  private toPixelPoint(pt: DrawPoint): { x: number; y: number } {
    const canvas = this.drawCanvas.nativeElement;
    const w = canvas.width || 1;
    const h = canvas.height || 1;
    let x = pt.nx * w;
    let y = pt.ny * h;

    if (pt.time != null && this.chart) {
      let px = this.chart.timeScale().timeToCoordinate(pt.time as Time);
      if (px == null) {
        const nearest = this.findNearestCandleTime(pt.time);
        if (nearest != null) {
          px = this.chart.timeScale().timeToCoordinate(nearest as Time);
        }
      }
      if (px != null && Number.isFinite(px)) {
        x = px;
      }
    }

    if (pt.price != null && this.candleSeries) {
      const py = this.candleSeries.priceToCoordinate(pt.price);
      if (py != null && Number.isFinite(py)) {
        y = py;
      }
    }
    return { x, y };
  }

  private snapPoint(x: number, y: number): { x: number; y: number } {
    if (!this.magnetEnabled || !this.candleSeries || !this.rawCandles.length) {
      return { x, y };
    }
    const price = this.candleSeries.coordinateToPrice(y);
    if (price == null) return { x, y };
    const last = this.rawCandles[this.rawCandles.length - 1];
    const candidates = [last.open, last.high, last.low, last.close];
    let bestY = y;
    let bestDist = 14;
    for (const p of candidates) {
      const py = this.candleSeries.priceToCoordinate(p);
      if (py != null && Math.abs(py - y) < bestDist) {
        bestDist = Math.abs(py - y);
        bestY = py;
      }
    }
    return { x, y: bestY };
  }

  onCanvasMouseDown(e: MouseEvent): void {
    this.indicatorsMenuOpen = false;
    this.styleMenuOpen = false;
    this.alertMenuOpen = false;
    if (this.drawTool === 'cursor' || this.lockDrawings) return;
    const rect = this.drawCanvas.nativeElement.getBoundingClientRect();
    const rawX = e.clientX - rect.left;
    const rawY = e.clientY - rect.top;
    const pt = this.toDrawPoint(rawX, rawY);

    if (this.drawTool === 'eraser') {
      const hit = this.hitTestDrawings(rawX, rawY);
      if (hit !== null) {
        const removed = this.drawings.splice(hit, 1)[0];
        if (removed) this.redoStack.push(removed);
        this.selectedDrawingIndex = null;
        this.redrawCanvas();
        this.emitDrawings();
      }
      return;
    }

    if (this.drawTool === 'select') {
      const hit = this.hitTestDrawings(rawX, rawY);
      this.selectedDrawingIndex = hit;
      if (hit !== null) {
        this.isDraggingSelected = true;
        this.dragLastPos = { x: rawX, y: rawY };
        this.dragOriginPixels = this.drawings[hit].points.map((p) => this.toPixelPoint(p));
      }
      this.redrawCanvas();
      return;
    }

    if (this.drawTool === 'text') {
      this.textPromptX = Math.min(Math.max(10, rawX), Math.max(20, rect.width - 180));
      this.textPromptY = Math.min(Math.max(10, rawY), Math.max(20, rect.height - 40));
      this.textPromptValue = '';
      this.textPromptVisible = true;
      return;
    }

    if (this.drawTool === 'hline') {
      this.redoStack = [];
      this.drawings.push({
        type: 'hline',
        color: '#155DFC',
        points: [{ nx: 0, ny: pt.ny, price: pt.price }, { nx: 1, ny: pt.ny, price: pt.price }]
      });
      this.redrawCanvas();
      this.emitDrawings();
      return;
    }

    if (this.drawTool === 'vline') {
      this.redoStack = [];
      this.drawings.push({
        type: 'vline',
        color: '#64748B',
        points: [{ nx: pt.nx, ny: 0 }, { nx: pt.nx, ny: 1 }]
      });
      this.redrawCanvas();
      this.emitDrawings();
      return;
    }

    this.isDrawing = true;
    const colorMap: Record<string, string> = {
      line: '#155DFC',
      ray: '#155DFC',
      fib: '#7E22CE',
      long: '#16A34A',
      short: '#DC2626',
      rect: '#0D9488',
      pen: '#D97706',
      highlighter: 'rgba(245, 158, 11, 0.35)',
      arrow: '#155DFC',
      ruler: '#2563EB'
    };
    this.activeDrawing = {
      type: this.drawTool,
      color: colorMap[this.drawTool] || '#155DFC',
      points: [pt]
    };
  }

  onCanvasMouseMove(e: MouseEvent): void {
    const rect = this.drawCanvas.nativeElement.getBoundingClientRect();
    const rawX = e.clientX - rect.left;
    let rawY = e.clientY - rect.top;

    if (this.isDraggingSelected && this.selectedDrawingIndex !== null && this.dragLastPos) {
      const totalDx = rawX - this.dragLastPos.x;
      const totalDy = rawY - this.dragLastPos.y;
      const item = this.drawings[this.selectedDrawingIndex];
      if (item && this.dragOriginPixels.length === item.points.length) {
        item.points = this.dragOriginPixels.map((orig) =>
          this.toDrawPoint(orig.x + totalDx, orig.y + totalDy, true)
        );
        this.redrawCanvas();
      }
      return;
    }

    if (!this.isDrawing || !this.activeDrawing) return;

    // Auto-snap straight horizontal / vertical for Trend Line, Ray, Arrow (within 6px or holding Shift)
    if (
      (this.activeDrawing.type === 'line' ||
        this.activeDrawing.type === 'ray' ||
        this.activeDrawing.type === 'arrow') &&
      this.activeDrawing.points.length >= 1
    ) {
      const startPix = this.toPixelPoint(this.activeDrawing.points[0]);
      const dx = rawX - startPix.x;
      const dy = rawY - startPix.y;
      if (Math.abs(dy) <= 6 || (e.shiftKey && Math.abs(dy) <= Math.abs(dx) * 0.4)) {
        rawY = startPix.y;
      } else if (e.shiftKey && Math.abs(dx) <= Math.abs(dy) * 0.4) {
        const snappedPt = this.toDrawPoint(startPix.x, rawY);
        this.activeDrawing.points = [this.activeDrawing.points[0], snappedPt];
        this.redrawCanvas();
        return;
      }
    }

    const pt = this.toDrawPoint(rawX, rawY);

    if (this.activeDrawing.type === 'pen' || this.activeDrawing.type === 'highlighter') {
      this.activeDrawing.points.push(pt);
    } else {
      this.activeDrawing.points = [this.activeDrawing.points[0], pt];
    }
    this.redrawCanvas();
  }

  onCanvasMouseUp(): void {
    if (this.isDraggingSelected) {
      this.isDraggingSelected = false;
      this.dragLastPos = null;
      this.dragOriginPixels = [];
      this.emitDrawings();
      return;
    }
    if (!this.isDrawing || !this.activeDrawing) return;
    this.isDrawing = false;
    if (this.activeDrawing.points.length >= 2) {
      this.redoStack = [];
      this.drawings.push(this.activeDrawing);
      this.emitDrawings();
    }
    this.activeDrawing = null;
    this.redrawCanvas();
  }

  commitTextNote(): void {
    const val = this.textPromptValue.trim();
    if (val) {
      this.redoStack = [];
      const pt = this.toDrawPoint(this.textPromptX, this.textPromptY);
      this.drawings.push({
        type: 'text',
        color: '#111827',
        points: [pt],
        text: val
      });
      this.redrawCanvas();
      this.emitDrawings();
    }
    this.textPromptVisible = false;
    this.textPromptValue = '';
  }

  cancelTextNote(): void {
    this.textPromptVisible = false;
    this.textPromptValue = '';
  }

  onPanePointerEnter(): void {
    this.isPointerInside = true;
  }

  onPanePointerLeave(): void {
    this.isPointerInside = false;
  }

  onPaneInteraction(): void {
    this.scheduleRedraw();
  }

  private scheduleRedraw(): void {
    if (this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.redrawCanvas();
    });
  }

  syncTimeRange(range: VisibleTimeWindow): void {
    if (!this.chart || !range || this.isPointerInside) return;
    try {
      this.isApplyingExternalSync = true;
      if (this.syncResetTimer) clearTimeout(this.syncResetTimer);
      this.chart.timeScale().setVisibleRange({
        from: range.from as Time,
        to: range.to as Time
      });
      requestAnimationFrame(() => this.redrawCanvas());
    } catch {
      // Ignore if target timeframe has fewer bars or range is outside bounds
    } finally {
      this.syncResetTimer = setTimeout(() => {
        this.isApplyingExternalSync = false;
      }, 80);
    }
  }

  private getActiveCandles(): CandlePoint[] {
    if (this.replayActive && this.replayIndex > 0) {
      return this.rawCandles.slice(0, this.replayIndex);
    }
    return this.rawCandles;
  }

  private initChart(): void {
    const el = this.chartContainer.nativeElement;
    const initH = this.fillContainer ? (el.clientHeight || this.height) : this.height;

    this.ngZone.runOutsideAngular(() => {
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
          borderColor: '#E5E7EB',
          autoScale: true,
          scaleMargins: { top: 0.12, bottom: 0.16 }
        },
        timeScale: {
          borderColor: '#E5E7EB',
          timeVisible: true,
          secondsVisible: false,
          rightOffset: 12,
          barSpacing: 8,
          minBarSpacing: 0.5,
          fixLeftEdge: false,
          fixRightEdge: false,
          lockVisibleTimeRangeOnResize: true
        },
        crosshair: {
          vertLine: { color: '#94A3B8', width: 1, style: LineStyle.Dashed },
          horzLine: { color: '#94A3B8', width: 1, style: LineStyle.Dashed }
        },
        kineticScroll: {
          mouse: true,
          touch: true
        },
        handleScroll: {
          mouseWheel: true,
          pressedMouseMove: true,
          horzTouchDrag: true,
          vertTouchDrag: true
        },
        handleScale: {
          axisPressedMouseMove: { time: true, price: true },
          axisDoubleClickReset: { time: true, price: true },
          mouseWheel: true,
          pinch: true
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

      this.lineSeries = this.chart.addSeries(LineSeries, {
        color: '#155DFC',
        lineWidth: 2,
        visible: false
      });

      this.areaSeries = this.chart.addSeries(AreaSeries, {
        lineColor: '#155DFC',
        topColor: 'rgba(21, 93, 252, 0.25)',
        bottomColor: 'rgba(21, 93, 252, 0.0)',
        lineWidth: 2,
        visible: false
      });

      this.ema20Series = this.chart.addSeries(LineSeries, { color: '#155DFC', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      this.ema50Series = this.chart.addSeries(LineSeries, { color: '#D97706', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      this.ema200Series = this.chart.addSeries(LineSeries, { color: '#7E22CE', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      this.sma20Series = this.chart.addSeries(LineSeries, { color: '#0EA5E9', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      this.bbUpperSeries = this.chart.addSeries(LineSeries, { color: '#0D9488', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
      this.bbLowerSeries = this.chart.addSeries(LineSeries, { color: '#0D9488', lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false });
      this.vwapSeries = this.chart.addSeries(LineSeries, { color: '#EC4899', lineWidth: 1, priceLineVisible: false, lastValueVisible: false });
      this.supertrendSeries = this.chart.addSeries(LineSeries, { color: '#16A34A', lineWidth: 2, priceLineVisible: false, lastValueVisible: false });

      this.volumeSeries = this.chart.addSeries(HistogramSeries, {
        priceFormat: { type: 'volume' },
        priceScaleId: 'vol',
        priceLineVisible: false,
        lastValueVisible: false,
        visible: false
      });
      this.chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });

      this.rsiSeries = this.chart.addSeries(LineSeries, { color: '#7E22CE', lineWidth: 1, priceScaleId: 'rsi', priceLineVisible: false });
      this.chart.priceScale('rsi').applyOptions({ scaleMargins: { top: 0.78, bottom: 0.02 } });

      this.macdSeries = this.chart.addSeries(LineSeries, { color: '#155DFC', lineWidth: 1, priceScaleId: 'macd', priceLineVisible: false });
      this.macdSignalSeries = this.chart.addSeries(LineSeries, { color: '#F59E0B', lineWidth: 1, priceScaleId: 'macd', priceLineVisible: false });
      this.chart.priceScale('macd').applyOptions({ scaleMargins: { top: 0.8, bottom: 0.02 } });

      this.chart.subscribeCrosshairMove((param) => {
        if (!param || !this.candleSeries) return;
        const now = performance.now();
        if (now - this.lastOhlcEmitAt < 80) return;

        const bar = param.seriesData.get(this.candleSeries) as
          | { open: number; high: number; low: number; close: number }
          | undefined;
        if (bar) {
          if (
            !this.ohlc ||
            this.ohlc.o !== bar.open ||
            this.ohlc.h !== bar.high ||
            this.ohlc.l !== bar.low ||
            this.ohlc.c !== bar.close
          ) {
            this.lastOhlcEmitAt = now;
            this.ngZone.run(() => {
              this.ohlc = { o: bar.open, h: bar.high, l: bar.low, c: bar.close };
            });
          }
        } else {
          const list = this.getActiveCandles();
          if (list.length > 0) {
            const last = list[list.length - 1];
            if (!this.ohlc || this.ohlc.c !== last.close || this.ohlc.o !== last.open) {
              this.lastOhlcEmitAt = now;
              this.ngZone.run(() => {
                this.ohlc = { o: last.open, h: last.high, l: last.low, c: last.close };
              });
            }
          }
        }
      });

      this.chart.timeScale().subscribeVisibleLogicalRangeChange(() => {
        this.scheduleRedraw();
      });

      this.chart.timeScale().subscribeVisibleTimeRangeChange((range) => {
        this.scheduleRedraw();
        if (this.isApplyingExternalSync || !this.isPointerInside || !range) return;
        const from = Number(range.from);
        const to = Number(range.to);
        if (Number.isFinite(from) && Number.isFinite(to)) {
          this.ngZone.run(() => this.timeRangeChanged.emit({ from, to }));
        }
      });

      this.resizeObserver = new ResizeObserver((entries) => {
        if (!this.chart || !entries.length) return;
        const { width, height } = entries[0].contentRect;
        if (width > 0) {
          const targetH = this.fillContainer && height > 0 ? height : this.height;
          this.chart.applyOptions({ width, height: targetH });
          this.syncCanvasSize();
        }
      });
      this.resizeObserver.observe(el);

      this.chartAbort?.abort();
      this.chartAbort = new AbortController();
      const sig = this.chartAbort.signal;
      let isChartDragging = false;

      el.addEventListener('wheel', () => this.scheduleRedraw(), { passive: true, signal: sig });
      el.addEventListener('dblclick', () => this.scheduleRedraw(), { passive: true, signal: sig });
      el.addEventListener(
        'pointerdown',
        () => {
          isChartDragging = true;
        },
        { passive: true, signal: sig }
      );
      window.addEventListener(
        'pointermove',
        () => {
          if (isChartDragging) this.scheduleRedraw();
        },
        { passive: true, signal: sig }
      );
      const stopDrag = () => {
        if (!isChartDragging) return;
        isChartDragging = false;
        this.scheduleRedraw();
      };
      window.addEventListener('pointerup', stopDrag, { passive: true, signal: sig });
      window.addEventListener('pointercancel', stopDrag, { passive: true, signal: sig });
    });
  }

  private syncCanvasSize(): void {
    const el = this.chartContainer.nativeElement;
    const canvas = this.drawCanvas.nativeElement;
    canvas.width = el.clientWidth || 500;
    canvas.height = el.clientHeight || this.height;
    this.redrawCanvas();
  }

  private redrawCanvas(): void {
    const canvas = this.drawCanvas.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (this.showDaySeparators) {
      this.drawDaySeparatorsOverlay(ctx, canvas);
    }

    if (this.showTradeFlow) {
      this.drawTradeFlowOverlay(ctx, canvas);
    }

    if (this.showBreakoutLines) {
      this.drawBreakoutPatternOverlay(ctx, canvas);
    }

    if (this.hideDrawings) return;

    const items = this.activeDrawing ? [...this.drawings, this.activeDrawing] : this.drawings;
    for (let idx = 0; idx < items.length; idx++) {
      const item = items[idx];
      const isSelected = idx === this.selectedDrawingIndex;
      const pts = item.points.map((p) => this.toPixelPoint(p));
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.fillStyle = item.color;
      ctx.lineWidth = item.type === 'highlighter' ? 12 : item.type === 'pen' ? 2 : 1.5;

      if (item.type === 'hline' && pts.length >= 1) {
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(0, pts[0].y);
        ctx.lineTo(canvas.width, pts[0].y);
        ctx.stroke();
        const priceVal = item.points[0].price ?? this.candleSeries?.coordinateToPrice(pts[0].y);
        if (priceVal != null) {
          ctx.setLineDash([]);
          ctx.font = '600 10px Inter, sans-serif';
          ctx.fillStyle = '#155DFC';
          ctx.fillText(`₹${Number(priceVal).toFixed(2)}`, 8, pts[0].y - 4);
        }
      } else if (item.type === 'vline' && pts.length >= 1) {
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, 0);
        ctx.lineTo(pts[0].x, canvas.height);
        ctx.stroke();
      } else if (item.type === 'line' && pts.length >= 2) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        ctx.lineTo(pts[1].x, pts[1].y);
        ctx.stroke();
      } else if (item.type === 'ray' && pts.length >= 2) {
        const p0 = pts[0];
        const p1 = pts[1];
        const dx = p1.x - p0.x;
        const dy = p1.y - p0.y;
        const scale = dx !== 0 ? (canvas.width - p0.x) / dx : 1;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p0.x + dx * Math.max(1, scale), p0.y + dy * Math.max(1, scale));
        ctx.stroke();
      } else if (item.type === 'arrow' && pts.length >= 2) {
        const [p0, p1] = pts;
        const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(p1.x - 10 * Math.cos(angle - Math.PI / 6), p1.y - 10 * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p1.x - 10 * Math.cos(angle + Math.PI / 6), p1.y - 10 * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      } else if (item.type === 'rect' && pts.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x);
        const y = Math.min(pts[0].y, pts[1].y);
        const w = Math.abs(pts[1].x - pts[0].x);
        const h = Math.abs(pts[1].y - pts[0].y);
        ctx.fillStyle = 'rgba(13, 148, 136, 0.12)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      } else if ((item.type === 'long' || item.type === 'short') && pts.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x);
        const w = Math.max(40, Math.abs(pts[1].x - pts[0].x));
        const entryY = pts[0].y;
        const targetY = pts[1].y;
        const diffY = Math.abs(targetY - entryY);
        const stopY = item.type === 'long' ? entryY + diffY * 0.5 : entryY - diffY * 0.5;
        ctx.fillStyle = 'rgba(22, 163, 74, 0.16)';
        ctx.fillRect(x, Math.min(entryY, targetY), w, diffY);
        ctx.fillStyle = 'rgba(220, 38, 38, 0.16)';
        ctx.fillRect(x, Math.min(entryY, stopY), w, diffY * 0.5);
        ctx.strokeStyle = '#111827';
        ctx.beginPath();
        ctx.moveTo(x, entryY);
        ctx.lineTo(x + w, entryY);
        ctx.stroke();
        ctx.font = '600 10px Inter, sans-serif';
        ctx.fillStyle = '#111827';
        ctx.fillText(item.type === 'long' ? 'Long (2.0R)' : 'Short (2.0R)', x + 4, entryY - 4);
      } else if (item.type === 'fib' && pts.length >= 2) {
        const y0 = pts[0].y;
        const y1 = pts[1].y;
        const x0 = Math.min(pts[0].x, pts[1].x);
        const x1 = Math.max(pts[0].x, pts[1].x);
        const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
        ctx.font = '600 9.5px Inter, sans-serif';
        for (const lvl of levels) {
          const ly = y0 + (y1 - y0) * lvl;
          ctx.beginPath();
          ctx.setLineDash([3, 3]);
          ctx.moveTo(x0, ly);
          ctx.lineTo(x1, ly);
          ctx.stroke();
          ctx.fillText(`${(lvl * 100).toFixed(1)}%`, x1 + 4, ly + 3);
        }
      } else if (item.type === 'ruler' && pts.length >= 2) {
        const x = Math.min(pts[0].x, pts[1].x);
        const y = Math.min(pts[0].y, pts[1].y);
        const w = Math.abs(pts[1].x - pts[0].x);
        const h = Math.abs(pts[1].y - pts[0].y);
        ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
        const p0 = this.candleSeries?.coordinateToPrice(pts[0].y);
        const p1 = this.candleSeries?.coordinateToPrice(pts[1].y);
        if (p0 != null && p1 != null && p0 !== 0) {
          const diff = Number(p1) - Number(p0);
          const pct = (diff / Number(p0)) * 100;
          const label = `${diff >= 0 ? '+' : ''}${diff.toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
          ctx.font = '600 10px Inter, sans-serif';
          ctx.fillStyle = '#155DFC';
          ctx.fillText(label, x + 6, y + 14);
        }
      } else if ((item.type === 'pen' || item.type === 'highlighter') && pts.length >= 2) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) {
          ctx.lineTo(pts[i].x, pts[i].y);
        }
        ctx.stroke();
      } else if (item.type === 'text' && item.text && pts.length >= 1) {
        ctx.font = '600 11.5px Inter, sans-serif';
        const padX = 6;
        const textW = ctx.measureText(item.text).width;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1;
        ctx.fillRect(pts[0].x - 2, pts[0].y - 14, textW + padX * 2, 20);
        ctx.strokeRect(pts[0].x - 2, pts[0].y - 14, textW + padX * 2, 20);
        ctx.fillStyle = '#111827';
        ctx.fillText(item.text, pts[0].x + padX - 2, pts[0].y);
      }

      if (isSelected) {
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#155DFC';
        ctx.lineWidth = 2;
        const handlePts = pts.length > 2 ? [pts[0], pts[pts.length - 1]] : pts;
        for (const hp of handlePts) {
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.restore();
    }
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
        this.rawCandles = (res.candles || [])
          .filter((c) => c.time > 0 && !seen.has(c.time) && seen.add(c.time))
          .sort((a, b) => a.time - b.time);

        if (!this.rawCandles.length) {
          this.errorMsg = 'No candles returned for this timeframe.';
          return;
        }

        const last = this.rawCandles[this.rawCandles.length - 1];
        this.ohlc = { o: last.open, h: last.high, l: last.low, c: last.close };

        this.buildDayBreaksCache();
        this.renderMainSeries();
        this.renderIndicators();
        this.applyStrategyLines();
        this.chart?.timeScale().fitContent();
        this.redrawCanvas();
      },
      error: (err) => {
        this.loading = false;
        this.errorMsg = err?.error?.detail || 'Unable to load candles.';
      }
    });
  }

  private renderMainSeries(): void {
    const list = this.getActiveCandles();
    if (!list.length) return;

    const bars = list.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close
    }));
    const linePts = list.map((c) => ({ time: c.time as UTCTimestamp, value: c.close }));

    if (this.chartStyle === 'hollow') {
      this.candleSeries?.applyOptions({
        visible: true,
        upColor: 'transparent',
        downColor: '#DC2626',
        borderUpColor: '#16A34A',
        borderDownColor: '#DC2626',
        wickUpColor: '#16A34A',
        wickDownColor: '#DC2626'
      });
      this.candleSeries?.setData(bars);
      this.lineSeries?.applyOptions({ visible: false });
      this.areaSeries?.applyOptions({ visible: false });
    } else if (this.chartStyle === 'line') {
      this.candleSeries?.applyOptions({ visible: false });
      this.lineSeries?.applyOptions({ visible: true });
      this.lineSeries?.setData(linePts);
      this.areaSeries?.applyOptions({ visible: false });
    } else if (this.chartStyle === 'area') {
      this.candleSeries?.applyOptions({ visible: false });
      this.lineSeries?.applyOptions({ visible: false });
      this.areaSeries?.applyOptions({ visible: true });
      this.areaSeries?.setData(linePts);
    } else {
      this.candleSeries?.applyOptions({
        visible: true,
        upColor: '#16A34A',
        downColor: '#DC2626',
        borderUpColor: '#16A34A',
        borderDownColor: '#DC2626',
        wickUpColor: '#16A34A',
        wickDownColor: '#DC2626'
      });
      this.candleSeries?.setData(bars);
      this.lineSeries?.applyOptions({ visible: false });
      this.areaSeries?.applyOptions({ visible: false });
    }
  }

  private renderIndicators(): void {
    const list = this.getActiveCandles();
    if (!list.length) return;

    this.ema20Series?.setData(this.showEma20 ? this.computeEma(list, 20) : []);
    this.ema50Series?.setData(this.showEma50 ? this.computeEma(list, 50) : []);
    this.ema200Series?.setData(this.showEma200 ? this.computeEma(list, 200) : []);
    this.sma20Series?.setData(this.showSma20 ? this.computeSma(list, 20) : []);

    if (this.showBB) {
      const bb = this.computeBB(list, 20, 2);
      this.bbUpperSeries?.setData(bb.upper);
      this.bbLowerSeries?.setData(bb.lower);
    } else {
      this.bbUpperSeries?.setData([]);
      this.bbLowerSeries?.setData([]);
    }

    this.vwapSeries?.setData(this.showVwap ? this.computeVwap(list) : []);
    this.supertrendSeries?.setData(this.showSupertrend ? this.computeSupertrend(list, 10, 3) : []);

    const hasVol = list.some((c) => c.volume > 0);
    this.noVolumeData = this.showVolume && !hasVol;
    this.chart?.priceScale('right').applyOptions({
      scaleMargins: { top: 0.06, bottom: this.showVolume && hasVol ? 0.22 : 0.06 }
    });
    this.volumeSeries?.applyOptions({ visible: this.showVolume && hasVol });
    this.volumeSeries?.setData(
      this.showVolume && hasVol
        ? list.map((c) => ({
            time: c.time as UTCTimestamp,
            value: c.volume || 0,
            color: c.close >= c.open ? 'rgba(22, 163, 74, 0.65)' : 'rgba(220, 38, 38, 0.65)'
          }))
        : []
    );

    this.rsiSeries?.setData(this.showRsi ? this.computeRsi(list, 14) : []);

    if (this.showMacd) {
      const m = this.computeMacd(list);
      this.macdSeries?.setData(m.macd);
      this.macdSignalSeries?.setData(m.signal);
    } else {
      this.macdSeries?.setData([]);
      this.macdSignalSeries?.setData([]);
    }

    // Indicator Price Lines (Prev Day High/Low & Pivots)
    if (this.candleSeries) {
      for (const pl of this.indicatorPriceLines) {
        this.candleSeries.removePriceLine(pl);
      }
      this.indicatorPriceLines = [];

      if (this.showKeyLevels && list.length > 5) {
        const recent = list.slice(-60);
        const sup =
          this.stock && this.stock.indicators.support_20d > 0
            ? this.stock.indicators.support_20d
            : Math.min(...recent.map((c) => c.low));
        const res =
          this.stock && this.stock.indicators.resistance_20d > 0
            ? this.stock.indicators.resistance_20d
            : Math.max(...recent.map((c) => c.high));
        const crucial = Number(((sup + res) / 2).toFixed(2));
        this.indicatorPriceLines.push(
          this.candleSeries.createPriceLine({ price: sup, color: '#16A34A', lineWidth: 2, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'SUP' }),
          this.candleSeries.createPriceLine({ price: res, color: '#DC2626', lineWidth: 2, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'RES' }),
          this.candleSeries.createPriceLine({ price: crucial, color: '#7C3AED', lineWidth: 2, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: 'CRUCIAL' })
        );
      }

      if (this.showPrevDayHL && list.length > 2) {
        const curCandles = this.getCurrentDayCandles(list);
        const prevCandles = this.getPreviousDayCandles(list);
        const dh = Math.max(...curCandles.map((c) => c.high));
        const dl = Math.min(...curCandles.map((c) => c.low));
        const pdh = Math.max(...prevCandles.map((c) => c.high));
        const pdl = Math.min(...prevCandles.map((c) => c.low));
        const pdo = prevCandles[0].open;
        const pdc = prevCandles[prevCandles.length - 1].close;
        this.indicatorPriceLines.push(
          this.candleSeries.createPriceLine({ price: dh, color: '#16A34A', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'DH' }),
          this.candleSeries.createPriceLine({ price: dl, color: '#DC2626', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'DL' }),
          this.candleSeries.createPriceLine({ price: pdh, color: '#059669', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'PDH' }),
          this.candleSeries.createPriceLine({ price: pdl, color: '#E11D48', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'PDL' }),
          this.candleSeries.createPriceLine({ price: pdo, color: '#64748B', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'PDO' }),
          this.candleSeries.createPriceLine({ price: pdc, color: '#F59E0B', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'PDC' })
        );
      }

      if (this.showPivots && list.length > 5) {
        const prevCandles = this.getPreviousDayCandles(list);
        const h = Math.max(...prevCandles.map((c) => c.high));
        const l = Math.min(...prevCandles.map((c) => c.low));
        const c = prevCandles[prevCandles.length - 1].close;
        const p = (h + l + c) / 3;
        const r1 = 2 * p - l;
        const s1 = 2 * p - h;
        const r2 = p + (h - l);
        const s2 = p - (h - l);
        this.indicatorPriceLines.push(
          this.candleSeries.createPriceLine({ price: p, color: '#D97706', lineWidth: 1, lineStyle: LineStyle.Solid, axisLabelVisible: true, title: 'P' }),
          this.candleSeries.createPriceLine({ price: r1, color: '#059669', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'R1' }),
          this.candleSeries.createPriceLine({ price: r2, color: '#047857', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'R2' }),
          this.candleSeries.createPriceLine({ price: s1, color: '#DC2626', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: 'S1' }),
          this.candleSeries.createPriceLine({ price: s2, color: '#B91C1C', lineWidth: 1, lineStyle: LineStyle.Dotted, axisLabelVisible: true, title: 'S2' })
        );
      }
    }
  }

  private computeSma(candles: CandlePoint[], period: number): { time: UTCTimestamp; value: number }[] {
    if (candles.length < period) return [];
    const out: { time: UTCTimestamp; value: number }[] = [];
    for (let i = period - 1; i < candles.length; i++) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
      out.push({ time: candles[i].time as UTCTimestamp, value: Number((sum / period).toFixed(2)) });
    }
    return out;
  }

  private computeEma(candles: CandlePoint[], period: number): { time: UTCTimestamp; value: number }[] {
    if (candles.length < period) return [];
    const k = 2 / (period + 1);
    const out: { time: UTCTimestamp; value: number }[] = [];
    let sum = 0;
    for (let i = 0; i < period; i++) sum += candles[i].close;
    let ema = sum / period;
    out.push({ time: candles[period - 1].time as UTCTimestamp, value: Number(ema.toFixed(2)) });
    for (let i = period; i < candles.length; i++) {
      ema = candles[i].close * k + ema * (1 - k);
      out.push({ time: candles[i].time as UTCTimestamp, value: Number(ema.toFixed(2)) });
    }
    return out;
  }

  private computeBB(candles: CandlePoint[], period: number, mult: number) {
    const upper: { time: UTCTimestamp; value: number }[] = [];
    const lower: { time: UTCTimestamp; value: number }[] = [];
    if (candles.length < period) return { upper, lower };
    for (let i = period - 1; i < candles.length; i++) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
      const mean = sum / period;
      let sq = 0;
      for (let j = i - period + 1; j <= i; j++) sq += (candles[j].close - mean) ** 2;
      const std = Math.sqrt(sq / period);
      const t = candles[i].time as UTCTimestamp;
      upper.push({ time: t, value: Number((mean + mult * std).toFixed(2)) });
      lower.push({ time: t, value: Number((mean - mult * std).toFixed(2)) });
    }
    return { upper, lower };
  }

  private computeVwap(candles: CandlePoint[]): { time: UTCTimestamp; value: number }[] {
    const out: { time: UTCTimestamp; value: number }[] = [];
    let cumPV = 0;
    let cumV = 0;
    for (const c of candles) {
      const typical = (c.high + c.low + c.close) / 3;
      const vol = c.volume > 0 ? c.volume : 1;
      cumPV += typical * vol;
      cumV += vol;
      out.push({ time: c.time as UTCTimestamp, value: Number((cumPV / cumV).toFixed(2)) });
    }
    return out;
  }

  private computeSupertrend(candles: CandlePoint[], period: number, mult: number): { time: UTCTimestamp; value: number }[] {
    if (candles.length < period + 2) return [];
    const out: { time: UTCTimestamp; value: number }[] = [];
    let atrSum = 0;
    for (let i = 1; i <= period; i++) {
      const tr = Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - candles[i - 1].close),
        Math.abs(candles[i].low - candles[i - 1].close)
      );
      atrSum += tr;
    }
    let atr = atrSum / period;
    let trendUp = true;
    let prevBand = candles[period].close;

    for (let i = period + 1; i < candles.length; i++) {
      const tr = Math.max(
        candles[i].high - candles[i].low,
        Math.abs(candles[i].high - candles[i - 1].close),
        Math.abs(candles[i].low - candles[i - 1].close)
      );
      atr = (atr * (period - 1) + tr) / period;
      const hl2 = (candles[i].high + candles[i].low) / 2;
      const upperBand = hl2 + mult * atr;
      const lowerBand = hl2 - mult * atr;

      if (candles[i].close > prevBand) trendUp = true;
      else if (candles[i].close < prevBand) trendUp = false;

      const st = trendUp ? Math.max(lowerBand, prevBand) : Math.min(upperBand, prevBand);
      prevBand = st;
      out.push({ time: candles[i].time as UTCTimestamp, value: Number(st.toFixed(2)) });
    }
    return out;
  }

  private computeRsi(candles: CandlePoint[], period: number): { time: UTCTimestamp; value: number }[] {
    if (candles.length <= period) return [];
    const out: { time: UTCTimestamp; value: number }[] = [];
    let gains = 0;
    let losses = 0;
    for (let i = 1; i <= period; i++) {
      const diff = candles[i].close - candles[i - 1].close;
      if (diff >= 0) gains += diff;
      else losses -= diff;
    }
    let avgGain = gains / period;
    let avgLoss = losses / period;
    for (let i = period + 1; i < candles.length; i++) {
      const diff = candles[i].close - candles[i - 1].close;
      avgGain = (avgGain * (period - 1) + Math.max(0, diff)) / period;
      avgLoss = (avgLoss * (period - 1) + Math.max(0, -diff)) / period;
      const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
      const rsi = 100 - 100 / (1 + rs);
      out.push({ time: candles[i].time as UTCTimestamp, value: Number(rsi.toFixed(2)) });
    }
    return out;
  }

  private computeMacd(candles: CandlePoint[]) {
    const ema12 = this.computeEma(candles, 12);
    const ema26 = this.computeEma(candles, 26);
    const map12 = new Map(ema12.map((p) => [p.time, p.value]));
    const macd: { time: UTCTimestamp; value: number }[] = [];
    for (const p of ema26) {
      const v12 = map12.get(p.time);
      if (v12 != null) {
        macd.push({ time: p.time, value: Number((v12 - p.value).toFixed(2)) });
      }
    }
    const signal: { time: UTCTimestamp; value: number }[] = [];
    if (macd.length >= 9) {
      const k = 2 / 10;
      let sum = 0;
      for (let i = 0; i < 9; i++) sum += macd[i].value;
      let sig = sum / 9;
      signal.push({ time: macd[8].time, value: Number(sig.toFixed(2)) });
      for (let i = 9; i < macd.length; i++) {
        sig = macd[i].value * k + sig * (1 - k);
        signal.push({ time: macd[i].time, value: Number(sig.toFixed(2)) });
      }
    }
    return { macd, signal };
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

  private drawTradeFlowOverlay(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
    if (!this.candleSeries || !this.chart) return;
    const candles = this.getActiveCandles();
    if (candles.length < 2) return;

    const last = candles[candles.length - 1];
    let entryLow = 0;
    let entryHigh = 0;
    let target1 = 0;
    let target2 = 0;
    let stopLoss = 0;

    const isBearish = Boolean(
      this.stock &&
        (this.stock.category === 'HIGH_RISK' ||
          this.stock.score <= 4.0 ||
          (this.stock.indicators.price < this.stock.indicators.ema_20 &&
            (this.stock.indicators.rsi < 45 || this.stock.indicators.macd_hist < 0)))
    );

    if (this.stock && this.stock.trade_levels && this.stock.trade_levels.entry_price > 0) {
      const entry = this.stock.trade_levels.entry_price;
      const atr = this.stock.indicators?.atr || entry * 0.01;
      const band = Math.max(atr * 0.45, entry * 0.004);
      entryLow = entry - band;
      entryHigh = entry + band;
      if (isBearish) {
        stopLoss = Number((entry + atr * 1.5).toFixed(2));
        target1 = Number((entry - atr * 2.0).toFixed(2));
        target2 = Number((entry - atr * 3.5).toFixed(2));
      } else {
        stopLoss = this.stock.trade_levels.stop_loss > 0 ? this.stock.trade_levels.stop_loss : entry - atr * 1.5;
        target1 = this.stock.trade_levels.target_1 > 0 ? this.stock.trade_levels.target_1 : entry + atr * 2.0;
        target2 = this.stock.trade_levels.target_2 > target1 ? this.stock.trade_levels.target_2 : target1 + atr * 1.5;
      }
    } else {
      const recent = candles.slice(-30);
      const minLow = Math.min(...recent.map((c) => c.low));
      const maxHigh = Math.max(...recent.map((c) => c.high));
      const range = Math.max(maxHigh - minLow, last.close * 0.01);
      const atr = range * 0.15;
      entryLow = minLow + range * 0.05;
      entryHigh = minLow + range * 0.25;
      stopLoss = minLow - atr * 0.6;
      target1 = maxHigh - range * 0.12;
      target2 = maxHigh + atr * 0.8;
    }

    const chartRight = Math.max(120, canvas.width - 72);
    const yEntryLow = this.candleSeries.priceToCoordinate(entryLow);
    const yEntryHigh = this.candleSeries.priceToCoordinate(entryHigh);
    const yT1 = this.candleSeries.priceToCoordinate(target1);
    const yT2 = this.candleSeries.priceToCoordinate(target2);
    const ySL = this.candleSeries.priceToCoordinate(stopLoss);

    const drawZoneBand = (
      yTopRaw: number | null,
      yBotRaw: number | null,
      fill: string,
      border: string,
      label: string,
      textColor: string
    ): void => {
      if (yTopRaw === null || yBotRaw === null) return;
      const top = Math.min(yTopRaw, yBotRaw);
      const height = Math.max(14, Math.abs(yBotRaw - yTopRaw));
      if (top > canvas.height || top + height < 0) return;

      ctx.save();
      ctx.fillStyle = fill;
      ctx.fillRect(0, top, chartRight, height);
      ctx.strokeStyle = border;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(0, top, chartRight, height);
      ctx.setLineDash([]);
      ctx.fillStyle = textColor;
      ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(label, 12, top + 12);
      ctx.restore();
    };

    if (isBearish) {
      // Sell / Short Entry Zone (Red/Rose)
      drawZoneBand(
        yEntryHigh,
        yEntryLow,
        'rgba(220, 38, 38, 0.12)',
        'rgba(220, 38, 38, 0.55)',
        `SELL / SHORT ZONE  ${entryLow.toFixed(2)} - ${entryHigh.toFixed(2)}`,
        '#B91C1C'
      );

      // Downside Target / Cover Zone (Teal/Green below)
      drawZoneBand(
        yT1,
        yT2,
        'rgba(22, 163, 74, 0.12)',
        'rgba(22, 163, 74, 0.55)',
        `COVER / TARGET ZONE  ${target2.toFixed(2)} - ${target1.toFixed(2)}`,
        '#15803D'
      );
    } else {
      // Buy Zone (Green)
      drawZoneBand(
        yEntryHigh,
        yEntryLow,
        'rgba(22, 163, 74, 0.12)',
        'rgba(22, 163, 74, 0.55)',
        `BUY ZONE  ${entryLow.toFixed(2)} - ${entryHigh.toFixed(2)}`,
        '#15803D'
      );

      // Sell / Target Zone (Blue/Teal above)
      drawZoneBand(
        yT2,
        yT1,
        'rgba(14, 165, 233, 0.12)',
        'rgba(14, 165, 233, 0.55)',
        `SELL / TARGET ZONE  ${target1.toFixed(2)} - ${target2.toFixed(2)}`,
        '#0369A1'
      );
    }

    // Stop Loss Line + Label (Red)
    if (ySL !== null && ySL >= 0 && ySL <= canvas.height) {
      ctx.save();
      ctx.strokeStyle = '#DC2626';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(0, ySL);
      ctx.lineTo(chartRight, ySL);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
      ctx.fillRect(0, ySL - 2, chartRight, 14);
      ctx.fillStyle = '#B91C1C';
      ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(`STOP LOSS  ${stopLoss.toFixed(2)}`, 12, ySL + 10);
      ctx.restore();
    }

    // Projected Price Flow Path (Current -> Entry Zone -> Target 1 -> Target 2)
    const lastX = this.barIndexToX(candles.length - 1, candles);
    const lastY = this.candleSeries.priceToCoordinate(last.close);
    if (lastX !== null && lastY !== null && yEntryLow !== null && yEntryHigh !== null && yT1 !== null) {
      const entryMidY = (yEntryLow + yEntryHigh) / 2;
      const x0 = Math.min(lastX, chartRight - 110);
      const x1 = Math.min(x0 + 36, chartRight - 72);
      const x2 = Math.min(x1 + 42, chartRight - 36);
      const x3 = Math.min(x2 + 34, chartRight - 8);
      const finalY = yT2 !== null ? yT2 : yT1;
      const flowColor = isBearish ? '#DC2626' : '#0F766E';

      ctx.save();
      ctx.strokeStyle = flowColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(x0, lastY);
      ctx.lineTo(x1, entryMidY);
      ctx.lineTo(x2, yT1);
      ctx.lineTo(x3, finalY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Arrowhead at target end
      const angle = Math.atan2(finalY - yT1, x3 - x2);
      const headLen = 8;
      ctx.fillStyle = flowColor;
      ctx.beginPath();
      ctx.moveTo(x3, finalY);
      ctx.lineTo(x3 - headLen * Math.cos(angle - Math.PI / 6), finalY - headLen * Math.sin(angle - Math.PI / 6));
      ctx.lineTo(x3 - headLen * Math.cos(angle + Math.PI / 6), finalY - headLen * Math.sin(angle + Math.PI / 6));
      ctx.closePath();
      ctx.fill();

      // Waypoint dots
      for (const [px, py, color] of [
        [x1, entryMidY, isBearish ? '#DC2626' : '#16A34A'],
        [x2, yT1, isBearish ? '#059669' : '#0284C7'],
        [x3, finalY, isBearish ? '#15803D' : '#0369A1']
      ] as [number, number, string][]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(px, py, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawBreakoutPatternOverlay(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
    if (!this.candleSeries || !this.chart) return;
    const candles = this.getActiveCandles();
    if (candles.length < 12) return;

    const windowLen = Math.min(60, candles.length);
    const startOffset = candles.length - windowLen;
    const slice = candles.slice(startOffset);
    const n = slice.length;

    // Collect local swing highs and swing lows (2-bar fractal)
    const swingHighs: { idx: number; price: number }[] = [];
    const swingLows: { idx: number; price: number }[] = [];
    for (let i = 2; i < n - 2; i++) {
      const h = slice[i].high;
      const l = slice[i].low;
      if (h >= slice[i - 1].high && h >= slice[i - 2].high && h >= slice[i + 1].high && h >= slice[i + 2].high) {
        swingHighs.push({ idx: i, price: h });
      }
      if (l <= slice[i - 1].low && l <= slice[i - 2].low && l <= slice[i + 1].low && l <= slice[i + 2].low) {
        swingLows.push({ idx: i, price: l });
      }
    }

    const pickTwoAnchors = (
      swings: { idx: number; price: number }[],
      isHigh: boolean
    ): [{ idx: number; price: number }, { idx: number; price: number }] => {
      if (swings.length >= 2) {
        const split = Math.floor(n * 0.55);
        const firstHalf = swings.filter((s) => s.idx < split);
        const secondHalf = swings.filter((s) => s.idx >= split);
        if (firstHalf.length > 0 && secondHalf.length > 0) {
          const a = firstHalf.reduce((best, cur) =>
            isHigh ? (cur.price > best.price ? cur : best) : cur.price < best.price ? cur : best
          );
          const b = secondHalf.reduce((best, cur) =>
            isHigh ? (cur.price > best.price ? cur : best) : cur.price < best.price ? cur : best
          );
          if (b.idx > a.idx) return [a, b];
        }
        return [swings[0], swings[swings.length - 1]];
      }

      // Fallback: extrema in first half vs second half
      const mid = Math.floor(n / 2);
      let idx1 = 0;
      let idx2 = mid;
      for (let i = 1; i < mid; i++) {
        if (isHigh ? slice[i].high > slice[idx1].high : slice[i].low < slice[idx1].low) idx1 = i;
      }
      for (let i = mid + 1; i < n - 1; i++) {
        if (isHigh ? slice[i].high > slice[idx2].high : slice[i].low < slice[idx2].low) idx2 = i;
      }
      return [
        { idx: idx1, price: isHigh ? slice[idx1].high : slice[idx1].low },
        { idx: idx2, price: isHigh ? slice[idx2].high : slice[idx2].low }
      ];
    };

    const [h1, h2] = pickTwoAnchors(swingHighs, true);
    const [l1, l2] = pickTwoAnchors(swingLows, false);
    if (h2.idx === h1.idx || l2.idx === l1.idx) return;

    const upperSlope = (h2.price - h1.price) / (h2.idx - h1.idx);
    const lowerSlope = (l2.price - l1.price) / (l2.idx - l1.idx);

    const lastIdx = n - 1;
    const upperAtLast = h1.price + upperSlope * (lastIdx - h1.idx);
    const lowerAtLast = l1.price + lowerSlope * (lastIdx - l1.idx);
    const startIdx = Math.min(h1.idx, l1.idx);
    const upperAtStart = h1.price + upperSlope * (startIdx - h1.idx);
    const lowerAtStart = l1.price + lowerSlope * (startIdx - l1.idx);

    const xStart = this.barIndexToX(startOffset + startIdx, candles);
    const xLast = this.barIndexToX(startOffset + lastIdx, candles);
    const xH1 = this.barIndexToX(startOffset + h1.idx, candles);
    const xH2 = this.barIndexToX(startOffset + h2.idx, candles);
    const xL1 = this.barIndexToX(startOffset + l1.idx, candles);
    const xL2 = this.barIndexToX(startOffset + l2.idx, candles);

    const yUpperStart = this.candleSeries.priceToCoordinate(upperAtStart);
    const yUpperLast = this.candleSeries.priceToCoordinate(upperAtLast);
    const yLowerStart = this.candleSeries.priceToCoordinate(lowerAtStart);
    const yLowerLast = this.candleSeries.priceToCoordinate(lowerAtLast);
    const yH1 = this.candleSeries.priceToCoordinate(h1.price);
    const yH2 = this.candleSeries.priceToCoordinate(h2.price);
    const yL1 = this.candleSeries.priceToCoordinate(l1.price);
    const yL2 = this.candleSeries.priceToCoordinate(l2.price);

    if (
      xStart === null ||
      xLast === null ||
      yUpperStart === null ||
      yUpperLast === null ||
      yLowerStart === null ||
      yLowerLast === null
    ) {
      return;
    }

    const chartRight = Math.max(120, canvas.width - 72);
    const extBars = 6;
    const dxPerBar = (xLast - xStart) / Math.max(1, lastIdx - startIdx);
    const xExt = Math.min(chartRight, xLast + dxPerBar * extBars);
    const yUpperExt = yUpperLast + ((yUpperLast - yUpperStart) / Math.max(1, xLast - xStart)) * (xExt - xLast);
    const yLowerExt = yLowerLast + ((yLowerLast - yLowerStart) / Math.max(1, xLast - xStart)) * (xExt - xLast);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, chartRight, canvas.height);
    ctx.clip();

    // Shaded Triangle / Channel fill
    ctx.fillStyle = 'rgba(99, 102, 241, 0.06)';
    ctx.beginPath();
    ctx.moveTo(xStart, yUpperStart);
    ctx.lineTo(xExt, yUpperExt);
    ctx.lineTo(xExt, yLowerExt);
    ctx.lineTo(xStart, yLowerStart);
    ctx.closePath();
    ctx.fill();

    // Upper Resistance Trendline
    ctx.strokeStyle = '#EA580C';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xStart, yUpperStart);
    ctx.lineTo(xLast, yUpperLast);
    ctx.stroke();

    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(xLast, yUpperLast);
    ctx.lineTo(xExt, yUpperExt);
    ctx.stroke();
    ctx.setLineDash([]);

    // Lower Support Trendline
    ctx.strokeStyle = '#0284C7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(xStart, yLowerStart);
    ctx.lineTo(xLast, yLowerLast);
    ctx.stroke();

    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(xLast, yLowerLast);
    ctx.lineTo(xExt, yLowerExt);
    ctx.stroke();
    ctx.setLineDash([]);

    // Swing anchor dots
    const drawDot = (x: number | null, y: number | null, color: string) => {
      if (x === null || y === null) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1;
      ctx.stroke();
    };
    drawDot(xH1, yH1, '#EA580C');
    drawDot(xH2, yH2, '#EA580C');
    drawDot(xL1, yL1, '#0284C7');
    drawDot(xL2, yL2, '#0284C7');

    // Classify Pattern & Breakout state
    const lastClose = slice[lastIdx].close;
    const flatThresh = lastClose * 0.0004;
    let patternName = 'TREND CHANNEL';
    if (upperSlope < -flatThresh && lowerSlope > flatThresh) {
      patternName = 'SYMMETRIC TRIANGLE';
    } else if (Math.abs(upperSlope) <= flatThresh && lowerSlope > flatThresh) {
      patternName = 'ASCENDING TRIANGLE';
    } else if (upperSlope < -flatThresh && Math.abs(lowerSlope) <= flatThresh) {
      patternName = 'DESCENDING TRIANGLE';
    } else if (upperSlope > flatThresh && lowerSlope > flatThresh) {
      patternName = 'RISING CHANNEL';
    } else if (upperSlope < -flatThresh && lowerSlope < -flatThresh) {
      patternName = 'FALLING WEDGE';
    }

    let statusText = 'WATCH BREAKOUT';
    let badgeBg = 'rgba(79, 70, 229, 0.14)';
    let badgeBorder = '#4F46E5';
    let badgeText = '#3730A3';

    if (lastClose > upperAtLast) {
      statusText = `BREAKOUT ↑ > ${upperAtLast.toFixed(2)}`;
      badgeBg = 'rgba(22, 163, 74, 0.16)';
      badgeBorder = '#16A34A';
      badgeText = '#15803D';
    } else if (lastClose < lowerAtLast) {
      statusText = `BREAKDOWN ↓ < ${lowerAtLast.toFixed(2)}`;
      badgeBg = 'rgba(220, 38, 38, 0.16)';
      badgeBorder = '#DC2626';
      badgeText = '#B91C1C';
    }

    const label = `${patternName} · ${statusText}`;
    ctx.font = 'bold 10px -apple-system, BlinkMacSystemFont, sans-serif';
    const tw = ctx.measureText(label).width;
    const bx = Math.max(12, Math.min(chartRight - tw - 20, xLast - tw * 0.5));
    const by = Math.max(8, Math.min(yUpperLast, yLowerLast) - 26);

    ctx.fillStyle = badgeBg;
    ctx.strokeStyle = badgeBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, tw + 14, 18, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = badgeText;
    ctx.fillText(label, bx + 7, by + 12);

    ctx.restore();
  }

  private barIndexToX(barIndex: number, candles: CandlePoint[]): number | null {
    if (!this.chart || barIndex < 0 || barIndex >= candles.length) return null;
    const ts = this.chart.timeScale();
    const logicalCoord = ts.logicalToCoordinate(barIndex as any);
    if (logicalCoord !== null && Number.isFinite(logicalCoord)) {
      return logicalCoord;
    }
    return ts.timeToCoordinate(candles[barIndex].time as Time);
  }

  private getIstDayNum(tsSec: number): number {
    return Math.floor((tsSec + 19800) / 86400);
  }

  private getIstDayKey(tsSec: number): string {
    return new Date(tsSec * 1000).toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short'
    });
  }

  private buildDayBreaksCache(): void {
    this.cachedDayBreaks = [];
    if (this.interval === '1d' || this.rawCandles.length < 2) return;
    const canvas = this.drawCanvas?.nativeElement;
    const ctx = canvas?.getContext('2d');
    if (ctx) {
      ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, sans-serif';
    }
    let prevDay = this.getIstDayNum(this.rawCandles[0].time);
    for (let i = 1; i < this.rawCandles.length; i++) {
      const dayNum = this.getIstDayNum(this.rawCandles[i].time);
      if (dayNum === prevDay) continue;
      prevDay = dayNum;
      const label = this.getIstDayKey(this.rawCandles[i].time);
      const width = ctx ? ctx.measureText(label).width : 38;
      this.cachedDayBreaks.push({ index: i, label, width });
    }
  }

  private getCurrentDayCandles(list: CandlePoint[]): CandlePoint[] {
    if (list.length === 0) return [];
    if (this.interval === '1d') return [list[list.length - 1]];
    const latestDay = this.getIstDayNum(list[list.length - 1].time);
    const out = list.filter((c) => this.getIstDayNum(c.time) === latestDay);
    return out.length > 0 ? out : [list[list.length - 1]];
  }

  private getPreviousDayCandles(list: CandlePoint[]): CandlePoint[] {
    if (list.length < 2) return list;
    if (this.interval === '1d') return [list[list.length - 2]];
    const latestDay = this.getIstDayNum(list[list.length - 1].time);
    let prevDay = -1;
    for (let i = list.length - 2; i >= 0; i--) {
      const d = this.getIstDayNum(list[i].time);
      if (d !== latestDay) {
        prevDay = d;
        break;
      }
    }
    if (prevDay < 0) return list.slice(-40, -1);
    const out = list.filter((c) => this.getIstDayNum(c.time) === prevDay);
    return out.length > 0 ? out : list.slice(-40, -1);
  }

  private drawDaySeparatorsOverlay(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
    if (!this.chart || this.interval === '1d' || this.cachedDayBreaks.length === 0) return;
    const candles = this.getActiveCandles();
    if (candles.length < 2) return;

    const chartRight = Math.max(120, canvas.width - 72);

    ctx.save();
    ctx.font = '600 9.5px -apple-system, BlinkMacSystemFont, sans-serif';

    for (const brk of this.cachedDayBreaks) {
      if (brk.index >= candles.length) break;
      const x = this.barIndexToX(brk.index, candles);
      if (x === null || x < 4 || x > chartRight) continue;

      ctx.strokeStyle = 'rgba(100, 116, 139, 0.38)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height - 22);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
      ctx.fillRect(x + 3, 4, brk.width + 8, 15);
      ctx.fillStyle = '#475569';
      ctx.fillText(brk.label, x + 7, 14);
    }

    ctx.restore();
  }
}
