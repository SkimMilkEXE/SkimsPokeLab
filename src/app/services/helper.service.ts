import { inject, Injectable } from '@angular/core';
import { TypeChart } from '../core/analysis';
import { completeTeam, patchGaps, SuggestInput, suggestSwaps, suggestTeammates, SuggestMember, Suggestion, Swap } from '../core/suggest';
import { newMember } from '../core/members';
import { TeamMember } from '../core/models';
import { toID } from '../core/names';
import { THREAT_RULES, ThreatRequest, ThreatResult } from '../core/threats';
import { PokemonUsage, UsageSource } from '../core/usage';
import { UsageRepository } from '../data/usage-repository';
import { AutoBuildService } from './auto-build.service';
import { SettingsService } from './settings.service';
import { ShowdownService } from './showdown.service';
import { StatsUpdateService } from './stats-update.service';

interface FormatData {
  source: UsageSource;
  pokemon: PokemonUsage[];
  doubles: boolean;
}

// the competitive helper: teammate suggestions, patch the gaps and the threat check, from the format's newest usage month
@Injectable({ providedIn: 'root' })
export class HelperService {
  private readonly usage = inject(UsageRepository);
  private readonly showdown = inject(ShowdownService);
  private readonly updates = inject(StatsUpdateService);
  private readonly builder = inject(AutoBuildService);
  private readonly settings = inject(SettingsService);

  // a month is ~290 pokemon; load it once per format and keep it until a new month is imported
  private readonly cache = new Map<string, Promise<FormatData | null>>();
  private cachedAt = -1;

  private formatData(format: string): Promise<FormatData | null> {
    if (this.cachedAt !== this.updates.imported()) {
      this.cache.clear();
      this.cachedAt = this.updates.imported();
    }
    if (!this.cache.has(format)) {
      const load = Promise.all([this.usage.month(format), this.showdown.isDoubles(format)])
        .then(([month, doubles]) => (month ? { ...month, doubles: !!doubles } : null));
      load.catch(() => this.cache.delete(format)); // let the next call retry
      this.cache.set(format, load);
    }
    return this.cache.get(format) as Promise<FormatData | null>;
  }

  // null when there are no usage stats saved for the format
  async suggestions(format: string, team: SuggestMember[], typesOf: (species: string) => string[] | null, chart: TypeChart, gen: number):
    Promise<{ source: UsageSource; suggestions: Suggestion[] } | null> {
    const found = await this.input(format, team, typesOf, chart, gen);
    return found ? { source: found.source, suggestions: suggestTeammates(found.input) } : null;
  }

  // swap suggestions: members a usage pick clearly beats on this team, with the trade-offs
  async swaps(format: string, team: SuggestMember[], typesOf: (species: string) => string[] | null, chart: TypeChart, gen: number):
    Promise<Swap[]> {
    const found = await this.input(format, team, typesOf, chart, gen);
    return found ? suggestSwaps(found.input) : [];
  }

  // complete my team: the picks for `open` empty slots, best first
  async complete(format: string, team: SuggestMember[], typesOf: (species: string) => string[] | null, chart: TypeChart, gen: number, open: number):
    Promise<{ source: UsageSource; picks: Suggestion[] } | null> {
    const found = await this.input(format, team, typesOf, chart, gen);
    return found ? { source: found.source, picks: completeTeam(found.input, open) } : null;
  }

  // threat check: the format's most used pokemon with their common sets, calculated against the team in the calc worker
  async threats(format: string, team: TeamMember[], gen: number): Promise<{ source: UsageSource; results: ThreatResult[] } | null> {
    const data = await this.formatData(format);
    if (!data) return null;
    const onTeam = new Set(team.map((m) => toID(m.species)));
    const top = data.pokemon
      .filter((p) => p.rawCount >= this.settings.value().minBattles && p.moves.length && !onTeam.has(toID(p.species)))
      .slice(0, THREAT_RULES.count);
    const threats = await Promise.all(top.map(async (p) => ({
      member: await this.builder.fromUsage(newMember(0, p.species, null, 'competitive'), p, gen),
      usagePct: p.usagePct,
      counters: p.counters.map((c) => c.species),
    })));
    return { source: data.source, results: await runThreatWorker({ gen, team, threats, doubles: data.doubles }) };
  }

  private async input(format: string, team: SuggestMember[], typesOf: (species: string) => string[] | null, chart: TypeChart, gen: number):
    Promise<{ source: UsageSource; input: SuggestInput } | null> {
    const data = await this.formatData(format);
    if (!data) return null;
    const names = await this.showdown.usageNames(gen);
    const { minBattles, weights } = this.settings.value();
    return {
      source: data.source,
      input: { team, pokemon: data.pokemon, typesOf, chart, gen, doubles: data.doubles, moveName: (id) => names.move(id) ?? id, minBattles, weights },
    };
  }

  async patchGaps(format: string, gaps: string[], onTeam: string[], typesOf: (species: string) => string[] | null, chart: TypeChart, gen: number) {
    const data = await this.formatData(format);
    return data ? { source: data.source, byType: patchGaps(gaps, data.pokemon, typesOf, chart, gen, onTeam, 3, this.settings.value().minBattles) } : null;
  }
}

function runThreatWorker(request: ThreatRequest): Promise<ThreatResult[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/calc.worker', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ ok: true; results: ThreatResult[] } | { ok: false; error: string }>) => {
      worker.terminate();
      if (data.ok) resolve(data.results);
      else reject(new Error(data.error));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
    worker.postMessage(request);
  });
}
