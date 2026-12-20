import { Injectable, NgZone } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { RegimeAnalysis, ScanRequest, StockAnalysis, ScanSummary, UniverseResponse } from '../models/stock.models';

export interface CandlePoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface StockNewsItem {
  title: string;
  publisher: string;
  link: string;
  published_at: string;
}

export interface StockFundamentals {
  sector: string;
  industry: string;
  market_cap_cr: number | null;
  pe_ratio: number | null;
  week_52_high: number | null;
  week_52_low: number | null;
  day_high: number | null;
  day_low: number | null;
  prev_open: number | null;
  prev_high: number | null;
  prev_low: number | null;
  prev_close: number | null;
}

export interface StockIntelResponse {
  symbol: string;
  fundamentals: StockFundamentals;
  news: StockNewsItem[];
}

export interface ScanEvent {
  type: 'status' | 'universe_ready' | 'regime' | 'progress' | 'stock_analyzed' | 'complete' | 'error';
  message?: string;
  data?: any;
  summary?: ScanSummary;
  total?: number;
  current_symbol?: string;
  completed?: number;
  percent?: number;
}

const STREAM_INACTIVITY_TIMEOUT_MS = 45000;

@Injectable({
  providedIn: 'root'
})
export class ScannerService {
  private baseUrl = 'http://localhost:8000/api/v1';

  constructor(private http: HttpClient, private zone: NgZone) {}

  getIndices(): Observable<{ indices: string[] }> {
    return this.http.get<{ indices: string[] }>(`${this.baseUrl}/scanner/indices`);
  }

  getUniverseStocks(indices: string[]): Observable<UniverseResponse> {
    const param = encodeURIComponent(indices.join(','));
    return this.http.get<UniverseResponse>(`${this.baseUrl}/scanner/universe?indices=${param}`);
  }

  getMarketRegime(): Observable<RegimeAnalysis> {
    return this.http.get<RegimeAnalysis>(`${this.baseUrl}/scanner/regime`);
  }

  getLatestResults(): Observable<{ summary: ScanSummary; results: StockAnalysis[] }> {
    return this.http.get<{ summary: ScanSummary; results: StockAnalysis[] }>(`${this.baseUrl}/scanner/latest`);
  }

  getSymbolHistory(
    symbol: string,
    interval: '1m' | '5m' | '10m' | '30m' | '1d'
  ): Observable<{ symbol: string; interval: string; candles: CandlePoint[] }> {
    return this.http.get<{ symbol: string; interval: string; candles: CandlePoint[] }>(
      `${this.baseUrl}/scanner/history/${encodeURIComponent(symbol)}`,
      { params: { interval } }
    );
  }

  cancelScan(): Observable<{ cancelled: boolean }> {
    return this.http.post<{ cancelled: boolean }>(`${this.baseUrl}/scanner/cancel`, {});
  }

  analyzeSingleStock(symbol: string, mode = 'swing'): Observable<StockAnalysis> {
    const clean = encodeURIComponent(symbol.trim().toUpperCase());
    return this.http.get<StockAnalysis>(`${this.baseUrl}/scanner/stock/${clean}?mode=${encodeURIComponent(mode)}`);
  }

  getStockIntel(symbol: string): Observable<StockIntelResponse> {
    const clean = encodeURIComponent(symbol.trim().toUpperCase());
    return this.http.get<StockIntelResponse>(`${this.baseUrl}/scanner/intel/${clean}`);
  }

  streamScan(request: ScanRequest): Observable<ScanEvent> {
    return new Observable<ScanEvent>(observer => {
      const controller = new AbortController();
      let inactivityTimer: ReturnType<typeof setTimeout> | undefined;

      const resetTimer = () => {
        if (inactivityTimer) {
          clearTimeout(inactivityTimer);
        }
        inactivityTimer = setTimeout(() => {
          controller.abort();
          this.zone.run(() => observer.error(new Error('Scan stream timed out waiting for server response')));
        }, STREAM_INACTIVITY_TIMEOUT_MS);
      };

      const clearTimer = () => {
        if (inactivityTimer) {
          clearTimeout(inactivityTimer);
          inactivityTimer = undefined;
        }
      };

      resetTimer();

      fetch(`${this.baseUrl}/scanner/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream'
        },
        body: JSON.stringify(request),
        signal: controller.signal
      })
      .then(response => {
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        const reader = response.body?.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';

        const processBlocks = (blocks: string[]) => {
          for (const block of blocks) {
            const lines = block.split('\n');
            for (const rawLine of lines) {
              const line = rawLine.trim();
              if (line.startsWith('data:')) {
                try {
                  const jsonStr = line.slice(5).trim();
                  if (!jsonStr) continue;
                  const eventData: ScanEvent = JSON.parse(jsonStr);
                  this.zone.run(() => observer.next(eventData));
                } catch (e) {
                  console.error('Error parsing SSE event data', e);
                }
              }
            }
          }
        };

        const read = () => {
          reader?.read().then(({ done, value }) => {
            if (done) {
              clearTimer();
              const remaining = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
              if (remaining) {
                processBlocks(remaining.split('\n\n'));
              }
              this.zone.run(() => observer.complete());
              return;
            }

            resetTimer();
            buffer += decoder.decode(value, { stream: true });
            const normalized = buffer.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
            const blocks = normalized.split('\n\n');
            buffer = blocks.pop() || '';

            processBlocks(blocks);

            read();
          }).catch(err => {
            clearTimer();
            if (err?.name !== 'AbortError') {
              this.zone.run(() => observer.error(err));
            }
          });
        };

        read();
      })
      .catch(err => {
        clearTimer();
        if (err?.name !== 'AbortError') {
          this.zone.run(() => observer.error(err));
        }
      });

      return () => {
        clearTimer();
        controller.abort();
      };
    });
  }
}
