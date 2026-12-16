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

export interface Folder {
  id: string;
  name: string;
}
