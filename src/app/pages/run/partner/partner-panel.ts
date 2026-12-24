import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, output, resource, signal, untracked } from '@angular/core';
import { Run } from '../../../core/models';
import { toID } from '../../../core/names';
import { leaveParty } from '../../../core/nuzlocke';
import { newRoomCode, PairState, readRoomCode, SoulLinkIssue, soulLinkIssues, SoulPair } from '../../../core/soul-link';
import { RunRepository } from '../../../data/run-repository';
import { FileFilter, FileService } from '../../../services/file.service';
import { GameDataService } from '../../../services/game-data.service';
import { LiveLink, LiveStatus, RELAY_URL } from '../../../services/live-link';
import { SettingsService } from '../../../services/settings.service';
import { Icon } from '../../../shared/icon/icon';
import { Sprite } from '../../../shared/sprite/sprite';
import { RunStore } from '../run-store';

const CODE_FILES: FileFilter[] = [{ name: 'Soul Link code', extensions: ['txt'] }];
const STATE_LABELS: Record<PairState, string> = { alive: 'Alive', dead: 'Dead', broken: 'Broken', waiting: 'Waiting', unpaired: 'Not linked' };
type PairFilter = 'all' | 'party' | 'box' | 'graveyard';
const LIVE_LABELS: Record<LiveStatus, string> = { off: 'Off', connecting: 'Connecting…', live: 'Waiting for partner', offline: 'Offline, trying again' };
const SEND_DELAY = 2000; // a burst of edits goes as one code

// soul link (plan 16.3.1): swap share codes with a partner, see both runs' pairs side by side, and fix what the
// rules say. codes only go online with live sync on, and nothing in your run changes without a click
@Component({
  selector: 'app-partner-panel',
  imports: [DatePipe, Icon, Sprite],
  templateUrl: './partner-panel.html',
  styleUrl: './partner-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartnerPanel {
  readonly run = input.required<Run>();
  readonly beaten = input<ReadonlySet<string>>(new Set()); // beaten boss ids, so beating one sends a new code
  readonly runChange = output<Run>(); // the run was saved with a new live room

  private readonly store = inject(RunStore);
  private readonly runs = inject(RunRepository);
  private readonly gameData = inject(GameDataService);
  private readonly files = inject(FileService);
  protected readonly settings = inject(SettingsService);

  protected readonly partner = this.store.partner;
  protected readonly stateLabels = STATE_LABELS;
  protected readonly paste = signal('');
  protected readonly message = signal<{ text: string; error: boolean } | null>(null);
  protected readonly askSwitch = signal(false); // a code from another run is waiting for a yes
  protected readonly confirmUnlink = signal(false);
  protected readonly filter = signal<PairFilter>('all');
  protected readonly busy = signal(false);

  // live sync: both players join the same relay room and codes are swapped automatically
  protected readonly relayReady = !!RELAY_URL;
  protected readonly joinText = signal('');
  private readonly live = new LiveLink({ code: (text) => void this.read(text, false), peer: () => void this.sendLive() });
  protected readonly partnerOnline = this.live.partnerOnline;
  protected readonly liveLabel = computed(() => (this.partnerOnline() ? 'Partner online' : LIVE_LABELS[this.live.status()]));
  protected readonly liveState = computed(() => (this.partnerOnline() ? 'online' : this.live.status()));
  protected readonly roomLabel = computed(() => {
    const room = this.run().rules.liveRoom;
    return room ? `${room.slice(0, 5)}-${room.slice(5)}` : null;
  });

  constructor() {
    // joins or leaves the run's room
    effect(() => {
      const room = this.run().rules.liveRoom;
      if (room && RELAY_URL) this.live.connect(room);
      else this.live.close();
    });
    // sends your code shortly after your run changes
    effect((onCleanup) => {
      this.store.current();
      this.store.encounters();
      this.beaten();
      if (untracked(this.live.status) !== 'live') return;
      const timer = setTimeout(() => void this.sendLive(), SEND_DELAY);
      onCleanup(() => clearTimeout(timer));
    });
    inject(DestroyRef).onDestroy(() => this.live.close());
  }

  // the run's game's pokemon: names for checking codes, sprites and first types
  private readonly dex = resource({
    params: () => this.run().game,
    loader: async ({ params }) => new Map((await this.gameData.getPokemon(params)).flatMap((p) => (p.showdown ? [[toID(p.showdown), p] as const] : []))),
  });

  protected readonly pairs = computed(() => this.store.pairsFor(this.run().rules));

  protected readonly issues = computed(() => {
    const dex = this.dex.hasValue() ? this.dex.value() : null;
    return soulLinkIssues(this.pairs(), this.run().rules, (species) => dex?.get(toID(species))?.types[0] ?? null);
  });

  protected readonly shown = computed(() => {
    const filter = this.filter();
    if (filter === 'all') return this.pairs();
    const want = filter === 'graveyard' ? ['dead', 'released'] : [filter];
    return this.pairs().filter((p) => want.includes(p.mine?.status ?? '') || want.includes(p.theirs?.status ?? ''));
  });

  // partner areas nobody has paired yet, for linking an area spelled differently in their game
  protected readonly openPartnerAreas = computed(() => {
    const used = new Set(this.pairs().filter((p) => p.mine && p.partnerArea).map((p) => toID(p.partnerArea!)));
    return [...new Set((this.partner()?.snapshot.encounters ?? []).map((e) => e.area))].filter((a) => !used.has(toID(a)));
  });

  protected spriteOf(species: string): number | null {
    return this.dex.hasValue() ? (this.dex.value().get(toID(species))?.sprite ?? null) : null;
  }

  protected nameOf(p: { nickname: string | null; species: string }): string {
    return p.nickname || p.species;
  }

  // ---------- your code ----------

  private async code(): Promise<string> {
    return this.store.shareCode(this.run(), this.settings.value().trainerName || 'Trainer');
  }

  protected async copyCode(): Promise<void> {
    await this.work(async () => {
      await navigator.clipboard.writeText(await this.code());
      this.say('Code copied. Paste it to your partner anywhere, like Discord.');
    });
  }

  protected async saveCode(): Promise<void> {
    await this.work(async () => {
      const name = `${this.run().name.replace(/[^\w -]+/g, '').trim() || 'run'} soul link.txt`;
      if (await this.files.saveFile(name, await this.code(), CODE_FILES)) this.say('Code saved.');
    });
  }

  // ---------- live sync ----------

  protected async startLive(): Promise<void> {
    await this.setRoom(newRoomCode());
  }

  protected async joinLive(): Promise<void> {
    const room = readRoomCode(this.joinText());
    if (!room) return this.say("That isn't a room code. It's 10 letters and numbers, like ABCDE-FGH23.", true);
    await this.setRoom(room);
    this.joinText.set('');
  }

  protected async stopLive(): Promise<void> {
    await this.setRoom(undefined);
  }

  protected async copyRoom(): Promise<void> {
    await this.work(async () => {
      await navigator.clipboard.writeText(this.roomLabel() ?? '');
      this.say('Room code copied. Your partner enters it under Live sync.');
    });
  }

  private async setRoom(liveRoom: string | undefined): Promise<void> {
    await this.work(async () => {
      const run = { ...this.run(), rules: { ...this.run().rules, liveRoom }, updatedAt: Date.now() };
      await this.runs.saveRun(run);
      this.runChange.emit(run);
      this.say(liveRoom ? 'Live sync is on. Your code is sent whenever your run changes.' : 'Live sync is off. Codes still work by hand.');
    });
  }

  private async sendLive(): Promise<void> {
    try {
      this.live.send(await this.code());
    } catch (err) {
      console.error(err); // the next change tries again
    }
  }

  // ---------- their code ----------

  protected async readPaste(switchPartner = false): Promise<void> {
    await this.read(this.paste(), switchPartner);
  }

  protected async openFile(): Promise<void> {
    await this.work(async () => {
      const text = await this.files.openText(CODE_FILES);
      if (text !== null) {
        this.paste.set(text);
        await this.read(text, false);
      }
    });
  }

  private async read(text: string, switchPartner: boolean): Promise<void> {
    if (!text.trim()) return this.say("Paste your partner's code first.", true);
    if (!this.dex.hasValue()) return this.say('The Pokédex is still loading. Try again in a moment.', true);
    const dex = this.dex.value();
    await this.work(async () => {
      const result = await this.store.importCode(this.run().id, text, (name) => dex.has(toID(name)), switchPartner);
      this.askSwitch.set(!!result.ask);
      if (result.ask) this.paste.set(text); // so Replace partner reads the same code, even one that came live
      this.say(result.message, !result.ok && !result.ask);
      if (result.ok) this.paste.set('');
    });
  }

  protected async unlink(): Promise<void> {
    await this.work(async () => {
      await this.store.removePartner(this.run().id);
      this.confirmUnlink.set(false);
      this.say('Partner unlinked. Your own run is unchanged.');
    });
  }

  protected async link(pair: SoulPair, partnerArea: string): Promise<void> {
    await this.work(() => (partnerArea ? this.store.saveLink(this.run().id, { myArea: pair.area, partnerArea }) : this.store.deleteLink(this.run().id, pair.area)));
  }

  // ---------- fixes, only on a click ----------

  // buries your pokemon with where and why taken from the partner's record
  protected async buryToMatch(issue: SoulLinkIssue): Promise<void> {
    const pair = this.pairs().find((p) => p.mine?.id === issue.pokemonId);
    const mine = pair?.mine;
    if (!pair || !mine) return;
    const theirs = pair.theirs;
    const diedTo = theirs ? `Soul Link: ${this.partner()?.trainer}'s ${this.nameOf(theirs)}${theirs.diedTo ? ` (${theirs.diedTo})` : ''}` : 'Soul Link';
    await this.work(async () => {
      const team = this.store.party();
      if (!team) throw new Error("this run's party team is missing");
      const result = leaveParty(mine, team, { status: 'dead', diedAt: theirs?.diedAt ?? pair.area, diedTo });
      await (mine.status === 'party' ? this.store.move(result.pokemon, result.team) : this.store.savePokemon(result.pokemon));
      this.say(`${this.nameOf(mine)} was buried to match.`);
    });
  }

  private say(text: string, error = false): void {
    this.message.set({ text, error });
  }

  private async work(job: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    try {
      await job();
    } catch (err) {
      console.error(err);
      this.say("That didn't work. Your run is unchanged.", true);
    } finally {
      this.busy.set(false);
    }
  }
}
