// shared team types, in showdown stat order: hp, atk, def, spa, spd, spe

export type TeamMode = 'competitive' | 'normal' | 'nuzlocke';

export interface StatTable {
  hp: number;
  atk: number;
  def: number;
  spa: number;
  spd: number;
  spe: number;
}

export interface TeamMember {
  slot: number; // 0-5
  species: string;
  nickname: string | null;
  level: number;
  item: string | null;
  ability: string | null;
  nature: string | null;
  teraType: string | null;
  moves: string[];
  evs: StatTable;
  ivs: StatTable;
  shiny: boolean; // old sets saved in runs and backups may not have it, so read it as truthy
}

export interface Team {
  id: string;
  name: string;
  mode: TeamMode;
  format: string | null; // showdown format id, competitive only
  game: string | null; // game id, normal and nuzlocke
  runId: string | null; // the nuzlocke run this is the party of
  folderId: string | null;
  createdAt: number; // unix ms
  updatedAt: number;
  members: TeamMember[];
}

// ---------- nuzlocke runs ----------

export type RunStatus = 'active' | 'won' | 'lost' | 'abandoned';

export interface RunRules {
  dupes: boolean; // skip species (by evolution family) already caught
  shiny: boolean; // shinies can always be caught
  species: boolean; // no two of the same family in the run, even across areas
  setMode: boolean; // no switching after a knockout
  // soul link (plan 16.3.1). optional so runs saved before it read as off
  soulLink?: boolean; // linked with a partner's run through share codes
  linkStarters?: boolean; // the two starters are a linked pair too
  typeClause?: TypeClause;
  liveRoom?: string; // live sync room code; kept out of share codes
}

// soul link type clause: no two pairs share a primary type, in your own party or across both players' parties
export type TypeClause = 'off' | 'party' | 'both';

export type BooleanRule = 'dupes' | 'shiny' | 'species' | 'setMode';

export interface Run {
  id: string;
  name: string;
  game: string; // game version id
  rules: RunRules;
  status: RunStatus;
  createdAt: number;
  updatedAt: number;
}

export type RunPokemonStatus = 'party' | 'box' | 'dead' | 'released';

// one catch. while in the party its set lives on the run's team, at partySlot
export interface RunPokemon {
  id: string;
  runId: string;
  species: string; // showdown name
  nickname: string | null;
  level: number | null;
  area: string; // where it was caught
  shiny: boolean;
  status: RunPokemonStatus;
  partySlot: number | null; // 0-5 while in the party, else null
  diedAt: string | null; // where it fainted
  diedTo: string | null; // what knocked it out
  set: TeamMember | null; // its set while boxed or dead, so moves survive leaving the party
  caughtAt: number;
}

export type EncounterOutcome = 'caught' | 'failed' | 'fled' | 'skipped' | 'dupe';

// the one counted encounter for an area
export interface RunEncounter {
  runId: string;
  area: string;
  species: string | null;
  outcome: EncounterOutcome;
  runPokemonId: string | null;
}

export interface RunBoss {
  runId: string;
  bossId: string;
  beatenAt: number;
}

export interface Folder {
  id: string;
  name: string;
}
