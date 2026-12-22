declare module 'bun:sqlite' {
  export interface Statement {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  }

  export class Database {
    constructor(filename?: string, options?: { create?: boolean; readonly?: boolean });
    exec(query: string): void;
    prepare(query: string): Statement;
    transaction<T extends (...args: unknown[]) => unknown>(fn: T): T;
    close(): void;
  }
}

declare const Bun: {
  password: {
    hashSync(password: string): string;
    verifySync(password: string, hash: string): boolean;
  };
};
