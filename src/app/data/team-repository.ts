import { Folder, Team } from '../core/models';

// abstract class doubles as the angular injection token, see provideTeamRepository
export abstract class TeamRepository {
  abstract listTeams(): Promise<Team[]>;
  abstract getTeam(id: string): Promise<Team | null>;
  abstract saveTeam(team: Team): Promise<void>; // insert or replace, members included
  abstract deleteTeam(id: string): Promise<void>;

  abstract listFolders(): Promise<Folder[]>;
  abstract saveFolder(folder: Folder): Promise<void>;
  abstract deleteFolder(id: string): Promise<void>; // teams in it move to no folder
}
