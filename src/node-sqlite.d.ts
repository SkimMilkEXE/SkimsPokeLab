// just the part of node's built-in sqlite the repository tests use, so @types/node isn't needed
declare module 'node:sqlite' {
  type Value = string | number | null;
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): { run(...values: Value[]): unknown; all(...values: Value[]): unknown[] };
  }
}
