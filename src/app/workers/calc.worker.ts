/// <reference lib="webworker" />
import * as lib from '@smogon/calc';
import { threatCheck, ThreatRequest } from '../core/threats';

// the threat check runs thousands of damage calcs, so it stays off the ui thread
addEventListener('message', ({ data }: MessageEvent<ThreatRequest>) => {
  try {
    postMessage({ ok: true, results: threatCheck(lib, data.gen, data.team, data.threats, data.doubles) });
  } catch (err) {
    postMessage({ ok: false, error: String(err) });
  }
});
