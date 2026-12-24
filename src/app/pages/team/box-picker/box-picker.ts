import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { RunPokemon } from '../../../core/models';
import { Sprite } from '../../../shared/sprite/sprite';

// one boxed catch the party can take, or why it can't
export interface BoxOption {
  pokemon: RunPokemon;
  sprite: number | null;
  caughtAs: string | null; // first caught as, when it has evolved since
  blocked: string | null;
}

// a nuzlocke party's slot picker: the run's box in a modal dialog, with the pokedex as a fallback for games
// whose catches can't be logged from encounters
@Component({
  selector: 'app-box-picker',
  imports: [Sprite],
  templateUrl: './box-picker.html',
  styleUrl: './box-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoxPicker implements AfterViewInit {
  readonly options = input.required<BoxOption[]>();
  readonly picked = output<RunPokemon>();
  readonly byHand = output<void>();
  readonly closed = output<void>();

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
  }

  // same as the pokedex picker: tell the parent straight away, the dialog's close event is only a fallback
  protected close(): void {
    this.dialog().nativeElement.close();
    this.closed.emit();
  }
}
