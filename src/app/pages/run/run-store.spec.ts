import { TestBed } from '@angular/core/testing';
import { MemoryRunRepository } from '../../data/memory-run-repository';
import { MemoryTeamRepository } from '../../data/memory-team-repository';
import { RunRepository } from '../../data/run-repository';
import { TeamRepository } from '../../data/team-repository';
import { makeCatch, makeRun } from '../../data/test-runs';
import { buildSnapshot, encodeShareCode } from '../../core/share-code';
import { RunStore } from './run-store';

const known = () => true;
const codeFor = (runId: string, sentAt: number, trainer = 'May') =>
  encodeShareCode(buildSnapshot(makeRun(runId), [makeCatch('t1', runId, { species: 'Treecko' })], [], [], trainer, sentAt));

describe('RunStore soul link', () => {
  async function setup() {
    const teams = new MemoryTeamRepository();
    const runs = new MemoryRunRepository(teams);
    await runs.saveRun(makeRun('me', { rules: { dupes: true, shiny: true, species: false, setMode: false, soulLink: true } }));
    TestBed.configureTestingModule({ providers: [RunStore, { provide: RunRepository, useValue: runs }, { provide: TeamRepository, useValue: teams }] });
    const store = TestBed.inject(RunStore);
    await store.load('me');
    return { store, runs };
  }

  it('links a partner, takes newer codes and ignores older ones', async () => {
    const { store, runs } = await setup();
    expect((await store.importCode('me', await codeFor('them', 100), known)).message).toBe("Linked with May's run.");
    expect((await store.importCode('me', await codeFor('them', 200), known)).message).toBe("Updated May's run.");
    expect((await store.importCode('me', await codeFor('them', 150), known)).ok).toBe(false);
    expect((await runs.getPartner('me'))?.changedAt).toBe(200);
  });

  it('refuses your own code and asks before switching partners', async () => {
    const { store } = await setup();
    expect((await store.importCode('me', await codeFor('me', 100), known)).message).toContain('your own code');
    await store.importCode('me', await codeFor('them', 100), known);
    await store.saveLink('me', { myArea: 'A', partnerArea: 'B' });
    const ask = await store.importCode('me', await codeFor('other', 300, 'Wally'), known);
    expect(ask.ask).toBe(true);
    expect(store.partner()?.trainer).toBe('May');
    expect((await store.importCode('me', await codeFor('other', 300, 'Wally'), known, true)).ok).toBe(true);
    expect(store.partner()?.trainer).toBe('Wally');
    expect(store.links()).toEqual([]); // the old partner's area links don't carry over
  });
});
