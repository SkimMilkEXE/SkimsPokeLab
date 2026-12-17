import { BossPrepRequest, BossPrepResult } from '../core/boss-prep';
import { ThreatRequest, ThreatResult } from '../core/threats';

// runs one job in a fresh calc worker (workers/calc.worker.ts) and closes it when done
export function runCalcWorker(request: ThreatRequest): Promise<ThreatResult[]>;
export function runCalcWorker(request: BossPrepRequest): Promise<BossPrepResult>;
export function runCalcWorker(request: ThreatRequest | BossPrepRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/calc.worker', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ ok: true; results: unknown } | { ok: false; error: string }>) => {
      worker.terminate();
      if (data.ok) resolve(data.results);
      else reject(new Error(data.error));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
    worker.postMessage(request);
  });
}
