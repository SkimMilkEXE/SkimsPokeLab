/// <reference lib="webworker" />
import { parseChaos } from '../core/usage';

// parses a smogon chaos file (several MB of json) off the ui thread and sends back the trimmed stats
addEventListener('message', ({ data }: MessageEvent<{ text: string; month: string }>) => {
  try {
    postMessage({ ok: true, imp: parseChaos(JSON.parse(data.text), data.month) });
  } catch (err) {
    postMessage({ ok: false, error: String(err) });
  }
});
