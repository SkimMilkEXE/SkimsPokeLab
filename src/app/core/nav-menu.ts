import { TeamMode } from './models';

// the app bar's dropdown menus. to add a screen, add an item here: `screen` for one that works on the open
// team (/team/:id/<screen>), `path` for a standalone tool that works without a team

export interface NavItemDef {
  label: string;
  screen?: string; // team screen, '' is the team itself
  path?: string; // standalone route
  modes?: TeamMode[]; // only for these team modes
}

export interface NavGroupDef {
  label: string;
  teamOnly?: boolean; // the whole menu hides until a team is open
  items: NavItemDef[];
}

export const NAV_MENUS: NavGroupDef[] = [
  {
    label: 'Team',
    teamOnly: true,
    items: [
      { label: 'Overview', screen: '' },
      { label: 'Team sheet', screen: 'sheet' },
    ],
  },
  {
    label: 'Tools',
    items: [
      { label: 'Type chart', path: '/types' },
      { label: 'Coverage calc', path: '/coverage' },
      { label: 'Analysis', screen: 'analysis' },
      { label: 'Damage calc', screen: 'calc' },
      { label: 'Threat check', screen: 'threats', modes: ['competitive'] },
    ],
  },
];

export interface NavLink {
  label: string;
  route: string[] | null; // null when it needs a team and none is open
}

export interface NavMenu {
  label: string;
  links: NavLink[];
}

export interface OpenTeam {
  id: string;
  mode: TeamMode;
}

// the menus for the current screen: team screens point at the open team, or are disabled without one
export function buildNav(team: OpenTeam | null, menus: NavGroupDef[] = NAV_MENUS): NavMenu[] {
  return menus.flatMap((menu) => {
    if (!team && menu.teamOnly) return [];
    const links = menu.items
      .filter((item) => !team || !item.modes || item.modes.includes(team.mode))
      .map((item): NavLink => {
        if (item.path !== undefined) return { label: item.label, route: [item.path] };
        if (!team) return { label: item.label, route: null };
        return { label: item.label, route: item.screen ? ['/team', team.id, item.screen] : ['/team', team.id] };
      });
    return links.length ? [{ label: menu.label, links }] : [];
  });
}

// the team id in a url like /team/abc or /team/abc/calc, or null off team screens
export function teamIdFromUrl(url: string): string | null {
  const match = /^\/team\/([^/?#]+)/.exec(url);
  return match ? decodeURIComponent(match[1]) : null;
}
