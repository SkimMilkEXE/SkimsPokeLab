import { ChangeDetectionStrategy, Component, computed, inject, input, resource, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Run, RunPokemon, TeamMember } from '../../../core/models';
import { toID } from '../../../core/names';
import { ADDED_BY_HAND, catchFromMember, caughtAs, evolveCatch, evolvedAbility, joinParty, LeaveParty, leaveParty } from '../../../core/nuzlocke';
import { DexPokemon } from '../../../core/dex';
import { GameDataService } from '../../../services/game-data.service';
import { EvolutionStep, RunService } from '../../../services/run.service';
import { Icon } from '../../../shared/icon/icon';
import { Sprite } from '../../../shared/sprite/sprite';
import { RunStore } from '../run-store';

// the run's catches: party, box and graveyard, and moving them between (milestone 8)
@Component({
  selector: 'app-box-panel',
  imports: [NgTemplateOutlet, RouterLink, Icon, Sprite],
  templateUrl: './box-panel.html',
  styleUrl: './box-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoxPanel {
  readonly run = input.required<Run>();

  private readonly store = inject(RunStore);
  private readonly gameData = inject(GameDataService);
  private readonly runService = inject(RunService);

  protected readonly party = this.store.party;
  protected readonly addedByHand = ADDED_BY_HAND;
  protected readonly error = signal<string | null>(null);
  protected readonly saving = signal(false);

  // the catch whose "fainted" form is open, and what's typed in it
  protected readonly fainting = signal<string | null>(null);
  protected readonly diedAt = signal('');
  protected readonly diedTo = signal('');

  // the catch whose evolve choices are open, and those choices (null while loading)
  protected readonly evolving = signal<string | null>(null);
  protected readonly evolveOptions = signal<EvolutionStep[] | null>(null);

  // the game's pokemon by showdown name, for sprites and evolutions
  private readonly dex = resource({
    loader: async () => new Map((await this.gameData.getPokemon(this.run().game)).flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : []))),
  });

  // catches as they are now, so a party member evolved on the team shows evolved
  private readonly byStatus = (status: RunPokemon['status']) =>
    computed(() => this.store.current().filter((p) => p.status === status));
  protected readonly inParty = computed(() =>
    this.store.current().filter((p) => p.status === 'party').sort((a, b) => (a.partySlot ?? 0) - (b.partySlot ?? 0)));
  protected readonly boxed = this.byStatus('box');
  protected readonly dead = this.byStatus('dead');
  protected readonly released = this.byStatus('released');

  // party members added on the team screen by hand, not from a catch
  protected readonly extras = computed(() => {
    const slots = new Set(this.inParty().map((p) => p.partySlot));
    return (this.party()?.members ?? []).filter((m) => !slots.has(m.slot));
  });

  // soul link: each catch's partner, "May's Treecko"
  private readonly partners = computed(() => {
    const trainer = this.store.partner()?.trainer ?? '';
    return new Map(this.store.pairsFor(this.run().rules).flatMap((p) =>
      (p.mine && p.theirs ? [[p.mine.id, `${trainer}'s ${p.theirs.nickname || p.theirs.species}${p.state === 'alive' ? '' : ` (${p.state})`}`] as const] : [])));
  });

  protected partnerOf(p: RunPokemon): string | null {
    return this.partners().get(p.id) ?? null;
  }

  private entryOf(species: string): DexPokemon | null {
    return this.dex.hasValue() ? (this.dex.value().get(toID(species)) ?? null) : null;
  }

  protected spriteOf(species: string): number | null {
    return this.entryOf(species)?.sprite ?? null;
  }

  protected caughtAsOf(p: RunPokemon): string | null {
    return caughtAs(p, this.store.encounters());
  }

  protected nameOf(p: RunPokemon): string {
    return p.nickname || p.species;
  }

  protected async addToParty(p: RunPokemon): Promise<void> {
    const team = this.party();
    if (!team) return this.error.set("This run's party team is missing.");
    const soulLink = this.store.soulLinkBlock(this.run().rules, p.id);
    if (soulLink) return this.error.set(soulLink);
    const result = joinParty(p, this.store.caught(), team);
    if (typeof result === 'string') return this.error.set(result);
    await this.save(() => this.store.move(result.pokemon, result.team));
  }

  protected async moveOut(p: RunPokemon, to: LeaveParty): Promise<void> {
    const team = this.party();
    if (!team) return this.error.set("This run's party team is missing.");
    const result = leaveParty(p, team, to);
    await this.save(() => (p.status === 'party' ? this.store.move(result.pokemon, result.team) : this.store.savePokemon(result.pokemon)));
  }

  // a hand-added member becomes a tracked catch the first time it's boxed or buried
  protected adopt(member: TeamMember): RunPokemon {
    return catchFromMember(member, this.run().id, crypto.randomUUID(), Date.now());
  }

  protected extraKey(member: TeamMember): string {
    return `slot-${member.slot}`;
  }

  protected openFainted(p: { id: string }): void {
    this.fainting.set(this.fainting() === p.id ? null : p.id);
    this.diedAt.set('');
    this.diedTo.set('');
  }

  protected async confirmFainted(p: RunPokemon | TeamMember): Promise<void> {
    if (!('id' in p)) p = this.adopt(p);
    await this.moveOut(p, { status: 'dead', diedAt: this.diedAt(), diedTo: this.diedTo() });
    this.fainting.set(null);
  }

  // ---------- evolving ----------

  protected async openEvolve(p: RunPokemon): Promise<void> {
    if (this.evolving() === p.id) return this.evolving.set(null);
    this.evolving.set(p.id);
    this.evolveOptions.set(null);
    const entry = this.entryOf(p.species);
    try {
      // only the next stage: evolving twice is two clicks, as in the game
      const steps = entry ? await this.runService.evolutions(this.run().game, entry) : [];
      if (this.evolving() === p.id) this.evolveOptions.set(steps.filter((s) => s.from.key === entry?.key && s.into.showdown));
    } catch (err) {
      console.error(err);
      if (this.evolving() === p.id) this.evolveOptions.set([]);
    }
  }

  protected async evolve(p: RunPokemon, step: EvolutionStep): Promise<void> {
    const team = this.party();
    if (!team || !step.into.showdown) return this.error.set("This run's party team is missing.");
    const names = (e: DexPokemon) => e.abilities.map((a) => a.name);
    const result = evolveCatch(p, team, step.into.showdown, (a) => evolvedAbility(a, names(step.from), names(step.into)));
    await this.save(() => (p.status === 'party' ? this.store.move(result.pokemon, result.team) : this.store.savePokemon(result.pokemon)));
    this.evolving.set(null);
  }

  protected async release(p: RunPokemon): Promise<void> {
    if (!confirm(`Release ${this.nameOf(p)}? It can't come back.`)) return;
    await this.moveOut(p, { status: 'released' });
  }

  private async save(work: () => Promise<void>): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await work();
    } catch (err) {
      console.error(err);
      this.error.set("That couldn't be saved. The lists show what's saved.");
      await this.store.load(this.run().id).catch(() => undefined);
    } finally {
      this.saving.set(false);
    }
  }
}
