import { Injectable } from '@angular/core';
import { calcLib, CalcLib } from '../core/calc';

// @smogon/calc is a few MB, so it's only loaded the first time a calc screen needs it
@Injectable({ providedIn: 'root' })
export class CalcService {
  private lib: Promise<CalcLib> | null = null;

  load(): Promise<CalcLib> {
    this.lib ??= import('@smogon/calc').then(calcLib);
    this.lib.catch(() => (this.lib = null)); // let the next call retry
    return this.lib;
  }
}
