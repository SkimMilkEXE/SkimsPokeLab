import { Boss } from './bosses';
import { DEFAULT_RULES, levelCap, newRun, nextBoss } from './nuzlocke';

const boss = (id: string, aceLevel: number): Boss => ({ id, name: id, kind: 'gym', types: ['rock'], aceLevel, badge: 'x' });
const bosses = [boss('roxanne', 15), boss('brawly', 19), boss('wattson', 24)];

describe('newRun', () => {
  it('makes an active run and an empty nuzlocke party team linked to it', () => {
    const { run, team } = newRun({ id: 'r1', teamId: 't1', name: '  Hardcore  ', game: 'emerald', rules: DEFAULT_RULES, now: 5 });
    expect(run).toEqual({ id: 'r1', name: 'Hardcore', game: 'emerald', rules: DEFAULT_RULES, status: 'active', createdAt: 5, updatedAt: 5 });
    expect(team).toMatchObject({ id: 't1', name: 'Hardcore', mode: 'nuzlocke', game: 'emerald', format: null, runId: 'r1', members: [] });
    expect(run.rules).not.toBe(DEFAULT_RULES); // a copy, so editing a run never changes the defaults
  });

  it('names a blank run', () => {
    expect(newRun({ id: 'r', teamId: 't', name: ' ', game: 'emerald', rules: DEFAULT_RULES, now: 1 }).run.name).toBe('Untitled run');
  });
});

describe('level caps', () => {
  it('uses the first boss not beaten yet, in story order', () => {
    expect(nextBoss(bosses, new Set())?.id).toBe('roxanne');
    expect(levelCap(bosses, new Set(['roxanne']))).toBe(19);
    expect(levelCap(bosses, new Set(['brawly']))).toBe(15); // beating one out of order doesn't skip roxanne
  });

  it('has no cap once every boss is beaten', () => {
    expect(nextBoss(bosses, new Set(bosses.map((b) => b.id)))).toBeNull();
    expect(levelCap(bosses, new Set(bosses.map((b) => b.id)))).toBeNull();
  });
});
