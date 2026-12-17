// downloads one month of smogon usage stats for the main formats and bundles them, so the competitive helper works
// offline on first launch (plan 7.1 step 1). run by hand about once a month: npm run build-stats
// smogon has no api: one request per file, one after another, with a user-agent naming the app
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatCutoffs, latestMonth, parseChaos, pickCutoff } from '../src/app/core/usage.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/assets/data/usage');
const STATS_URL = 'https://www.smogon.com/stats/';
const USER_AGENT = 'SkimsPokeLab/0.1 (+https://github.com/SkimMilkEXE/SkimsPokeLab)';
const FORMATS = ['gen9ou', 'gen9ubers', 'gen9uu']; // plus the newest gen 9 vgc format in the month

async function get(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.text();
}

const month = latestMonth(await get(STATS_URL));
if (!month) throw new Error('no months in the smogon stats listing');
const listing = await get(`${STATS_URL}${month}/chaos/`);
const vgc = [...new Set([...listing.matchAll(/href="(gen9vgc[a-z0-9]+)-\d+\.json"/g)].map((m) => m[1]))].sort().at(-1);

await mkdir(OUT, { recursive: true });
const saved = [];
for (const format of vgc ? [...FORMATS, vgc] : FORMATS) {
  const cutoff = pickCutoff(formatCutoffs(listing, format), 'second'); // the app's default cutoff
  if (cutoff === null) {
    console.warn(`${format}: no stats in ${month}, skipped`);
    continue;
  }
  const imp = parseChaos(JSON.parse(await get(`${STATS_URL}${month}/chaos/${format}-${cutoff}.json`)), month);
  await writeFile(path.join(OUT, `${format}.json`), JSON.stringify(imp));
  saved.push(format);
  console.log(`${format}: ${month} at ${cutoff}, ${imp.pokemon.length} pokemon`);
}
await writeFile(path.join(OUT, 'index.json'), JSON.stringify({ month, formats: saved }, null, 2) + '\n');
