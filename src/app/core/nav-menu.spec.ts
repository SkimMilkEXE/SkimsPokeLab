import { buildNav, NavGroupDef, teamIdFromUrl } from './nav-menu';

describe('buildNav', () => {
  it('hides the team menu and disables team tools when no team is open', () => {
    const nav = buildNav(null);
    expect(nav.map((m) => m.label)).toEqual(['Tools']);
    expect(nav[0].links.filter((l) => !['Type chart', 'Coverage calc'].includes(l.label)).every((l) => l.route === null)).toBe(true);
    expect(nav[0].links.find((l) => l.label === 'Type chart')?.route).toEqual(['/types']); // standalone, works without a team
    expect(nav[0].links.map((l) => l.label)).toContain('Threat check');
  });

  it('points team screens at the open team and filters by mode', () => {
    const competitive = buildNav({ id: 't1', mode: 'competitive' });
    expect(competitive[0].links).toEqual([
      { label: 'Overview', route: ['/team', 't1'] },
      { label: 'Team sheet', route: ['/team', 't1', 'sheet'] },
    ]);
    expect(competitive[1].links.find((l) => l.label === 'Threat check')?.route).toEqual(['/team', 't1', 'threats']);

    const normal = buildNav({ id: 't2', mode: 'normal' });
    expect(normal[1].links.map((l) => l.label)).toEqual(['Type chart', 'Coverage calc', 'Analysis', 'Damage calc']);
  });

  it('keeps standalone tools enabled without a team', () => {
    const menus: NavGroupDef[] = [{ label: 'Tools', items: [{ label: 'Stat calc', path: '/tools/stats' }, { label: 'Damage calc', screen: 'calc' }] }];
    expect(buildNav(null, menus)[0].links).toEqual([
      { label: 'Stat calc', route: ['/tools/stats'] },
      { label: 'Damage calc', route: null },
    ]);
  });
});

describe('teamIdFromUrl', () => {
  it('reads the id from team urls only', () => {
    expect(teamIdFromUrl('/team/abc')).toBe('abc');
    expect(teamIdFromUrl('/team/abc/member/2')).toBe('abc');
    expect(teamIdFromUrl('/team/abc?x=1')).toBe('abc');
    expect(teamIdFromUrl('/settings')).toBeNull();
    expect(teamIdFromUrl('/')).toBeNull();
  });
});
