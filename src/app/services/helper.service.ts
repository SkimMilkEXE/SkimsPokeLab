import { inject, Injectable } from '@angular/core';
import { TypeChart } from '../core/analysis';
import { patchGaps, suggestTeammates, SuggestMember, Suggestion } from '../core/suggest';
import { PokemonUsage, UsageSource } from '../core/usage';
import { UsageRepository } from '../data/usage-repository';
import { ShowdownService } from './showdown.service';
import { StatsUpdateService } from './stats-update.service';

interface FormatData {
  source: UsageSource;
  pokemon: PokemonUsage[];
  doubles: boolean;
}

// the competitive helper: teammate suggestions and patch the gaps, from the format's newest usage month
@Injectable({ providedIn: 'root' })
export class HelperService {
  private readonly usage = inject(UsageRepository);
  private readonly showdown = inject(ShowdownService);
  private readonly updates = inject(StatsUpdateService);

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
    const data = await this.formatData(format);
    if (!data) return null;
    const names = await this.showdown.usageNames(gen);
    const suggestions = suggestTeammates({
      team, pokemon: data.pokemon, typesOf, chart, gen, doubles: data.doubles, moveName: (id) => names.move(id) ?? id,
    });
    return { source: data.source, suggestions };
  }

  async patchGaps(format: string, gaps: string[], onTeam: string[], typesOf: (species: string) => string[] | null, chart: TypeChart, gen: number) {
    const data = await this.formatData(format);
    return data ? { source: data.source, byType: patchGaps(gaps, data.pokemon, typesOf, chart, gen, onTeam) } : null;
  }
}
