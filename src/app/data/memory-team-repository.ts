import { Folder, Team } from '../core/models';
import { TeamRepository } from './team-repository';

// in-memory stand-in for the browser (npm start) and tests. structuredClone keeps callers from mutating stored data
export class MemoryTeamRepository extends TeamRepository {
  private teams = new Map<string, Team>();
  private folders = new Map<string, Folder>();

  async listTeams(): Promise<Team[]> {
    return [...this.teams.values()].sort((a, b) => b.updatedAt - a.updatedAt).map((t) => structuredClone(t));
  }

  async getTeam(id: string): Promise<Team | null> {
    const team = this.teams.get(id);
    return team ? structuredClone(team) : null;
  }

  async saveTeam(team: Team): Promise<void> {
    if (team.folderId && !this.folders.has(team.folderId)) {
      throw new Error(`folder ${team.folderId} does not exist`); // same as the sql foreign key
    }
    this.teams.set(team.id, structuredClone(team));
  }

  async deleteTeam(id: string): Promise<void> {
    this.teams.delete(id);
  }

  async listFolders(): Promise<Folder[]> {
    return [...this.folders.values()].sort((a, b) => a.name.localeCompare(b.name)).map((f) => ({ ...f }));
  }

  async saveFolder(folder: Folder): Promise<void> {
    const clash = [...this.folders.values()].some((f) => f.name === folder.name && f.id !== folder.id);
    if (clash) throw new Error(`a folder named "${folder.name}" already exists`);
    this.folders.set(folder.id, { ...folder });
  }

  async deleteFolder(id: string): Promise<void> {
    this.folders.delete(id);
    for (const team of this.teams.values()) {
      if (team.folderId === id) team.folderId = null;
    }
  }
}
