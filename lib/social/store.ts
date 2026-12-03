import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { SocialError } from './notices';
import { emptySocialData, type SocialData } from './types';

const MAX_FILE_BYTES = 2_000_000;

export interface SocialStore {
  read(): Promise<SocialData>;
  update<T>(change: (data: SocialData) => T): Promise<T>;
}

export class MemorySocialStore implements SocialStore {
  data: SocialData = emptySocialData();
  queue: Promise<void> = Promise.resolve();

  read(): Promise<SocialData> {
    return this.enqueue(async () => structuredClone(this.data));
  }

  update<T>(change: (data: SocialData) => T): Promise<T> {
    return this.enqueue(async () => {
      const copy = structuredClone(this.data);
      const result = change(copy);
      this.data = copy;
      return result;
    });
  }

  enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }
}

export class FileSocialStore implements SocialStore {
  queue: Promise<void> = Promise.resolve();
  filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  read(): Promise<SocialData> {
    return this.enqueue(() => this.load());
  }

  update<T>(change: (data: SocialData) => T): Promise<T> {
    return this.enqueue(async () => {
      const data = await this.load();
      const result = change(data);
      await this.save(data);
      return result;
    });
  }

  enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async load(): Promise<SocialData> {
    let text: string;
    try {
      const info = await stat(this.filePath);
      if (!info.isFile() || info.size > MAX_FILE_BYTES) throw new SocialError('unavailable');
      text = await readFile(this.filePath, 'utf8');
    } catch (error) {
      if (isMissingFile(error)) return emptySocialData();
      if (error instanceof SocialError) throw error;
      throw new SocialError('unavailable');
    }

    try {
      const parsed = JSON.parse(text) as SocialData;
      if (
        parsed?.version !== 1 ||
        !Array.isArray(parsed.profiles) ||
        !Array.isArray(parsed.posts) ||
        !Array.isArray(parsed.replies) ||
        !Array.isArray(parsed.reports)
      ) {
        throw new SocialError('unavailable');
      }
      return parsed;
    } catch (error) {
      if (error instanceof SocialError) throw error;
      throw new SocialError('unavailable');
    }
  }

  async save(data: SocialData): Promise<void> {
    const directory = path.dirname(this.filePath);
    await mkdir(directory, { recursive: true });
    const temp = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    await rename(temp, this.filePath);
  }
}

function isMissingFile(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
}

// Local preview file only. A custom path must stay under .local or the OS temp directory.
export function resolveSocialDataFile(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string {
  const fallback = path.join(cwd, '.local', 'social-app.json');
  const custom = env.SOCIAL_APP_DATA_FILE?.trim();
  if (!custom) return fallback;
  const resolved = path.resolve(cwd, custom);
  const localRoot = path.join(cwd, '.local');
  const tempRoot = os.tmpdir();
  const allowed =
    resolved === fallback ||
    resolved.startsWith(`${localRoot}${path.sep}`) ||
    resolved.startsWith(`${tempRoot}${path.sep}`);
  return allowed ? resolved : fallback;
}
