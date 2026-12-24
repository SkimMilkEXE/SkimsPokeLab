import { makeCatch, makeRun } from '../data/test-runs';
import { buildSnapshot, CODE_PREFIX, decodeShareCode, encodeShareCode } from './share-code';

const known = (name: string) => ['Mudkip', 'Treecko'].includes(name);
const snapshot = () => buildSnapshot(
  makeRun('r1', { rules: { dupes: true, shiny: true, species: false, setMode: false, soulLink: true, typeClause: 'party' } }),
  [makeCatch('p1', 'r1', { status: 'dead', diedAt: 'Route 104', diedTo: 'Wingull', nickname: '' })],
  [{ runId: 'r1', area: 'Route 101', species: 'Mudkip', outcome: 'caught', runPokemonId: 'p1' }],
  [{ runId: 'r1', bossId: 'roxanne', beatenAt: 5 }],
  'Brendan', 1234,
);

// a code made from any json, to test what the reader refuses
async function codeFrom(value: unknown): Promise<string> {
  const writer = new CompressionStream('deflate-raw');
  const out = new Response(writer.readable).arrayBuffer();
  const w = writer.writable.getWriter();
  void w.write(new TextEncoder().encode(JSON.stringify(value)));
  void w.close();
  const bytes = new Uint8Array(await out);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return CODE_PREFIX + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

describe('share codes', () => {
  it('round-trips a run, even when a chat app wraps the code', async () => {
    const code = await encodeShareCode(snapshot());
    expect(code.startsWith(CODE_PREFIX)).toBe(true);
    const wrapped = code.replace(/(.{40})/g, '$1\n');
    const result = await decodeShareCode(wrapped, known);
    expect(result.snapshot).toEqual(snapshot());
    expect(result.snapshot?.pokemon[0].nickname).toBeNull(); // empty text is sent as nothing
  });

  it('refuses other text, newer versions, oversized and broken codes with a plain message', async () => {
    expect((await decodeShareCode('hello', known)).error).toContain("isn't a Skim's PokeLab share code");
    expect((await decodeShareCode('PKL2-abc', known)).error).toContain('newer version');
    expect((await decodeShareCode(CODE_PREFIX + 'a'.repeat(70000), known)).error).toContain('too long');
    expect((await decodeShareCode(CODE_PREFIX + '!!!', known)).error).toContain('damaged');
    expect((await decodeShareCode(CODE_PREFIX + 'AAAA', known)).error).toContain('damaged');
  });

  it('refuses missing fields and unknown species, and drops fields it does not know', async () => {
    const good = { app: 'skims-pokelab', v: 1, ...snapshot() };
    expect((await decodeShareCode(await codeFrom({ ...good, runId: undefined }), known)).error).toContain('run details are missing');
    const fake = { ...good, pokemon: [{ ...good.pokemon[0], species: 'Missingno' }] };
    expect((await decodeShareCode(await codeFrom(fake), known)).error).toContain('"Missingno" isn\'t a known Pokémon');
    const bad = { ...good, pokemon: [{ ...good.pokemon[0], level: 500 }] };
    expect((await decodeShareCode(await codeFrom(bad), known)).error).toContain('bad level');
    const extra = await decodeShareCode(await codeFrom({ ...good, secret: 'x', pokemon: [{ ...good.pokemon[0], evil: 1 }] }), known);
    expect(extra.snapshot).toEqual(snapshot());
  });
});
