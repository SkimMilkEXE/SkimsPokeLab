/// <reference lib="webworker" />
import * as calcModule from '@smogon/calc';
import { bossPrep, BossPrepRequest } from '../core/boss-prep';
import { calcLib } from '../core/calc';
import { threatCheck, ThreatRequest } from '../core/threats';

const lib = calcLib(calcModule);

// the threat check and boss prep run hundreds to thousands of damage calcs, so they stay off the ui thread
addEventListener('message', ({ data }: MessageEvent<ThreatRequest | BossPrepRequest>) => {
  try {
    const results = 'threats' in data ? threatCheck(lib, data.gen, data.team, data.threats, data.doubles) : bossPrep(lib, data);
    postMessage({ ok: true, results });
  } catch (err) {
    postMessage({ ok: false, error: String(err) });
  }
});
