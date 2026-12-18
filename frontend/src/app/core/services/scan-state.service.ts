import { Injectable } from '@angular/core';
import { BehaviorSubject, Subscription } from 'rxjs';
import {
  RegimeAnalysis,
  ScanProgress,
  ScanSummary,
  SetupCategory,
  StockAnalysis,
  UniverseStock
} from '../models/stock.models';
import { ScanEvent, ScannerService } from './scanner.service';

export type TradingMode = 'swing' | 'intraday' | 'options';

export const OPTION_INDICES = [
  'NIFTY_50',
  'BANK_NIFTY',
  'FINNIFTY',
  'MIDCPNIFTY',
  'SENSEX',
  'NIFTY_IT',
  'NIFTY_AUTO',
  'NIFTY_PHARMA',
  'NIFTY_FMCG',
  'NIFTY_METAL',
  'NIFTY_ENERGY',
  'NIFTY_INFRA'
];

const OPTION_INDEX_SYMBOLS = new Set([
  '^NSEI',
  '^NSEBANK',
  'NIFTY_FIN_SERVICE.NS',
  '^NSEMDCP50',
  '^BSESN',
  '^CNXIT',
  '^CNXAUTO',
  '^CNXPHARMA',
  '^CNXFMCG',
  '^CNXMETAL',
  '^CNXENERGY',
  '^CNXINFRA'
]);

const WATCHLIST_STORAGE_KEY = 'stokio_watchlist';
const DEFAULT_WATCHLIST = ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'INFY.NS', 'ICICIBANK.NS'];

@Injectable({
  providedIn: 'root'
})
export class ScanStateService {
  private activeModeSubject = new BehaviorSubject<TradingMode>('swing');
  private regimeSubject = new BehaviorSubject<RegimeAnalysis | null>(null);
  private indicesSubject = new BehaviorSubject<string[]>([
    'NIFTY_50',
    'NIFTY_100',
    'NIFTY_200',
    'BANK_NIFTY',
    'NIFTY_IT',
    'NIFTY_AUTO',
    'NIFTY_PHARMA'
  ]);
  private selectedIndicesSubject = new BehaviorSubject<string[]>(['NIFTY_50']);
  private optionIndicesSubject = new BehaviorSubject<string[]>(OPTION_INDICES);
  private selectedOptionIndicesSubject = new BehaviorSubject<string[]>([
    'NIFTY_50',
    'BANK_NIFTY',
    'FINNIFTY',
    'MIDCPNIFTY',
    'SENSEX'
  ]);
  private resultsByMode: Record<TradingMode, StockAnalysis[]> = {
    swing: [],
    intraday: [],
    options: []
  };
  private summaryByMode: Record<TradingMode, ScanSummary | null> = {
    swing: null,
    intraday: null,
    options: null
  };
  private resultsSubject = new BehaviorSubject<StockAnalysis[]>([]);
  private summarySubject = new BehaviorSubject<ScanSummary | null>(null);
  private progressSubject = new BehaviorSubject<ScanProgress | null>(null);
  private isScanningSubject = new BehaviorSubject<boolean>(false);
  private scanStatusMsgSubject = new BehaviorSubject<string>('Ready to scan');
  private selectedStockSubject = new BehaviorSubject<StockAnalysis | null>(null);
  private watchlistSubject = new BehaviorSubject<string[]>(this.loadWatchlistFromStorage());
  private universeStocksSubject = new BehaviorSubject<UniverseStock[]>([]);

  activeMode$ = this.activeModeSubject.asObservable();
  regime$ = this.regimeSubject.asObservable();
  indices$ = this.indicesSubject.asObservable();
  selectedIndices$ = this.selectedIndicesSubject.asObservable();
  optionIndices$ = this.optionIndicesSubject.asObservable();
  selectedOptionIndices$ = this.selectedOptionIndicesSubject.asObservable();
  results$ = this.resultsSubject.asObservable();
  summary$ = this.summarySubject.asObservable();
  progress$ = this.progressSubject.asObservable();
  isScanning$ = this.isScanningSubject.asObservable();
  scanStatusMsg$ = this.scanStatusMsgSubject.asObservable();
  selectedStock$ = this.selectedStockSubject.asObservable();
  watchlist$ = this.watchlistSubject.asObservable();
  universeStocks$ = this.universeStocksSubject.asObservable();

  private initialized = false;
  private scanSub?: Subscription;

  constructor(private scannerService: ScannerService) {}

  init(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;
    this.loadIndices();
    this.loadUniverseStocks();
    this.fetchMarketRegime();
    this.loadLatestResults();
  }

  loadUniverseStocks(): void {
    const indices = this.selectedIndicesSubject.value;
    if (!indices.length) {
      this.universeStocksSubject.next([]);
      return;
    }
    this.scannerService.getUniverseStocks(indices).subscribe({
      next: (res) => this.universeStocksSubject.next(res?.stocks || []),
      error: (err) => console.warn('Failed to load universe stocks', err)
    });
  }

  loadIndices(): void {
    this.scannerService.getIndices().subscribe({
      next: (res) => {
        if (res?.indices?.length) {
          this.indicesSubject.next(res.indices);
        }
      },
      error: (err) => console.error('Failed to load indices', err)
    });
  }

  fetchMarketRegime(): void {
    this.scannerService.getMarketRegime().subscribe({
      next: (res) => this.regimeSubject.next(res),
      error: (err) => console.warn('Could not fetch market regime', err)
    });
  }

  loadLatestResults(): void {
    this.scannerService.getLatestResults().subscribe({
      next: (res) => {
        if (res?.results?.length) {
          const sorted = [...res.results].sort((a, b) => b.score - a.score);
          this.resultsSubject.next(sorted);
          this.summarySubject.next(res.summary || null);
          this.scanStatusMsgSubject.next(
            `Loaded ${sorted.length} stocks (${res.summary?.scan_time_seconds ?? 0}s)`
          );
        }
      },
      error: () => {
        // 404 when no scan has been run yet is expected
      }
    });
  }

  toggleIndex(idx: string): void {
    if (this.isScanningSubject.value) {
      return;
    }
    const targetSubject =
      this.activeModeSubject.value === 'options'
        ? this.selectedOptionIndicesSubject
        : this.selectedIndicesSubject;
    const current = [...targetSubject.value];
    const i = current.indexOf(idx);
    if (i > -1) {
      if (current.length > 1) {
        current.splice(i, 1);
      }
    } else {
      current.push(idx);
    }
    targetSubject.next(current);
    if (this.activeModeSubject.value !== 'options') {
      this.loadUniverseStocks();
    }
  }

  setMode(mode: TradingMode): void {
    if (this.activeModeSubject.value !== mode) {
      this.activeModeSubject.next(mode);
      this.resultsSubject.next([...this.resultsByMode[mode]]);
      this.summarySubject.next(this.summaryByMode[mode]);
    }
  }

  get currentMode(): TradingMode {
    return this.activeModeSubject.value;
  }

  startScan(mode?: TradingMode): void {
    if (this.isScanningSubject.value) {
      return;
    }

    const scanMode = mode || this.activeModeSubject.value;
    if (mode) {
      this.activeModeSubject.next(mode);
    }

    this.scanSub?.unsubscribe();
    this.isScanningSubject.next(true);
    this.resultsByMode[scanMode] = [];
    this.summaryByMode[scanMode] = null;
    this.resultsSubject.next([]);
    this.summarySubject.next(null);
    this.progressSubject.next(null);
    this.scanStatusMsgSubject.next(`Starting ${scanMode} scan...`);

    const buffer: StockAnalysis[] = [];
    let lastFlushTime = 0;

    const flushResults = (force = false) => {
      const now = Date.now();
      if (force || now - lastFlushTime >= 180) {
        buffer.sort((a, b) => b.score - a.score);
        this.resultsByMode[scanMode] = [...buffer];
        if (this.activeModeSubject.value === scanMode) {
          this.resultsSubject.next([...buffer]);
        }
        lastFlushTime = now;
      }
    };

    const scanIndices =
      scanMode === 'options'
        ? this.selectedOptionIndicesSubject.value
        : this.selectedIndicesSubject.value;

    this.scanSub = this.scannerService
      .streamScan({
        indices: scanIndices,
        min_price: 50,
        max_price: scanMode === 'options' ? 500000 : 15000,
        mode: scanMode
      })
      .subscribe({
        next: (event: ScanEvent) => {
          if (event.type === 'status') {
            this.scanStatusMsgSubject.next(event.message || '');
          } else if (event.type === 'regime' && event.data) {
            this.regimeSubject.next(event.data);
          } else if (event.type === 'progress') {
            this.progressSubject.next({
              current_symbol: event.current_symbol || '',
              company_name: event.message || '',
              completed: event.completed || 0,
              total: event.total || 0,
              percent: event.percent || 0
            });
            this.scanStatusMsgSubject.next(`Analyzing ${event.current_symbol}...`);
          } else if (event.type === 'stock_analyzed' && event.data) {
            buffer.push(event.data);
            flushResults(false);
          } else if (event.type === 'complete') {
            flushResults(true);
            this.isScanningSubject.next(false);
            this.summaryByMode[scanMode] = event.summary || null;
            if (this.activeModeSubject.value === scanMode) {
              this.summarySubject.next(this.summaryByMode[scanMode]);
            }
            this.progressSubject.next(null);
            this.scanStatusMsgSubject.next(
              `Scan finished in ${event.summary?.scan_time_seconds || 0}s`
            );
          } else if (event.type === 'error') {
            flushResults(true);
            this.isScanningSubject.next(false);
            this.progressSubject.next(null);
            this.scanStatusMsgSubject.next(`Error: ${event.message}`);
          }
        },
        error: (err) => {
          flushResults(true);
          this.isScanningSubject.next(false);
          this.progressSubject.next(null);
          this.scanStatusMsgSubject.next(`Connection failed: ${err.message || 'Server error'}`);
        },
        complete: () => {
          flushResults(true);
          if (this.isScanningSubject.value) {
            this.isScanningSubject.next(false);
            this.progressSubject.next(null);
          }
        }
      });
  }

  openStockDetail(stock: StockAnalysis): void {
    this.selectedStockSubject.next(stock);
  }

  closeStockDetail(): void {
    this.selectedStockSubject.next(null);
  }

  isWatchlisted(symbol: string): boolean {
    const clean = symbol.toUpperCase();
    return this.watchlistSubject.value.some((s) => s.toUpperCase() === clean);
  }

  toggleWatchlist(symbol: string): void {
    const clean = symbol.trim().toUpperCase();
    if (!clean) {
      return;
    }
    const normalized = clean.endsWith('.NS') ? clean : `${clean}.NS`;
    const current = this.watchlistSubject.value;
    const exists = current.some((s) => s.toUpperCase() === normalized);
    const updated = exists
      ? current.filter((s) => s.toUpperCase() !== normalized)
      : [...current, normalized];

    this.watchlistSubject.next(updated);
    this.saveWatchlistToStorage(updated);
  }

  addToWatchlist(symbol: string): void {
    const clean = symbol.trim().toUpperCase();
    if (!clean) {
      return;
    }
    const normalized = clean.endsWith('.NS') ? clean : `${clean}.NS`;
    const current = this.watchlistSubject.value;
    if (!current.some((s) => s.toUpperCase() === normalized)) {
      const updated = [...current, normalized];
      this.watchlistSubject.next(updated);
      this.saveWatchlistToStorage(updated);
    }
  }

  removeFromWatchlist(symbol: string): void {
    const clean = symbol.trim().toUpperCase();
    const updated = this.watchlistSubject.value.filter((s) => s.toUpperCase() !== clean);
    this.watchlistSubject.next(updated);
    this.saveWatchlistToStorage(updated);
  }

  countByCategory(results: StockAnalysis[], category: SetupCategory): number {
    return results.filter((s) => s.category === category).length;
  }

  getSwingSetups(results: StockAnalysis[]): StockAnalysis[] {
    return results.filter(
      (s) => s.category === SetupCategory.PRIME_BUY || s.category === SetupCategory.WATCHLIST
    );
  }

  getIntradaySetups(results: StockAnalysis[]): StockAnalysis[] {
    return results
      .filter((s) => s.indicators.volume_ratio >= 1.1 || s.setup_type === 'BREAKOUT')
      .sort((a, b) => b.indicators.volume_ratio - a.indicators.volume_ratio);
  }

  isIndexSymbol(symbol: string): boolean {
    const clean = symbol.trim().toUpperCase();
    return OPTION_INDEX_SYMBOLS.has(clean) || clean.startsWith('^');
  }

  getOptionSetups(results: StockAnalysis[]): StockAnalysis[] {
    return results
      .filter((s) => this.isIndexSymbol(s.symbol))
      .sort((a, b) => b.score - a.score);
  }

  getAtmStrike(price: number): number {
    if (price >= 5000) return Math.round(price / 100) * 100;
    if (price >= 1000) return Math.round(price / 20) * 20;
    if (price >= 500) return Math.round(price / 10) * 10;
    return Math.round(price / 5) * 5;
  }

  getOptionBias(stock: StockAnalysis): { label: string; type: 'ce' | 'pe' | 'neutral' } {
    if (stock.category === SetupCategory.PRIME_BUY || (stock.score >= 6.5 && stock.indicators.rsi >= 55)) {
      return { label: 'BULLISH (BUY CE)', type: 'ce' };
    }
    if (stock.indicators.rsi < 42 && stock.indicators.price < stock.indicators.ema_20) {
      return { label: 'BEARISH (BUY PE)', type: 'pe' };
    }
    return { label: 'NEUTRAL / SPREAD', type: 'neutral' };
  }

  private loadWatchlistFromStorage(): string[] {
    try {
      const raw = localStorage.getItem(WATCHLIST_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Could not read watchlist from localStorage', e);
    }
    return DEFAULT_WATCHLIST;
  }

  private saveWatchlistToStorage(list: string[]): void {
    try {
      localStorage.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(list));
    } catch (e) {
      console.warn('Could not save watchlist to localStorage', e);
    }
  }
}

