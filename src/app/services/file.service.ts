import { Injectable } from '@angular/core';
import { isTauri } from '@tauri-apps/api/core';

export interface FileFilter {
  name: string;
  extensions: string[]; // without the dot
}

// save dialogs for text and binary files, and an open dialog for text files. the desktop app uses tauri's dialog and fs plugins;
// a plain browser (npm start) falls back to a download and a file input
@Injectable({ providedIn: 'root' })
export class FileService {
  // false when the user cancels the dialog
  async saveFile(fileName: string, data: string | Uint8Array<ArrayBuffer>, filters: FileFilter[]): Promise<boolean> {
    if (!isTauri()) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([data]));
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href)); // after the download has started
      return true;
    }
    const { save } = await import('@tauri-apps/plugin-dialog');
    const path = await save({ defaultPath: fileName, filters });
    if (!path) return false;
    // the dialog adds the picked path to the fs scope, so no folder needs a standing permission
    const { writeFile, writeTextFile } = await import('@tauri-apps/plugin-fs');
    await (typeof data === 'string' ? writeTextFile(path, data) : writeFile(path, data));
    return true;
  }

  // the file's text, or null when the user cancels
  async openText(filters: FileFilter[]): Promise<string | null> {
    if (!isTauri()) return this.pickInBrowser(filters);
    const { open } = await import('@tauri-apps/plugin-dialog');
    const path = await open({ multiple: false, directory: false, filters });
    if (!path) return null;
    const { readTextFile } = await import('@tauri-apps/plugin-fs');
    return readTextFile(path);
  }

  private pickInBrowser(filters: FileFilter[]): Promise<string | null> {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = filters.flatMap((f) => f.extensions.map((e) => `.${e}`)).join(',');
      input.addEventListener('change', () => resolve(input.files?.[0]?.text() ?? null));
      input.addEventListener('cancel', () => resolve(null));
      input.click();
    });
  }
}
