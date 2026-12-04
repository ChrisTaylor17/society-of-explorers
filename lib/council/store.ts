import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CouncilError } from './notices';
import { emptyCouncilData, type CouncilData, type CouncilRemark, type CouncilSitting } from './types';

const MAX_FILE_BYTES = 2_000_000;

export interface CouncilStore {
  read(): Promise<CouncilData>;
  update<T>(change: (data: CouncilData) => T): Promise<T>;
}

export class MemoryCouncilStore implements CouncilStore {
  data: CouncilData = emptyCouncilData();
  queue: Promise<void> = Promise.resolve();

  read(): Promise<CouncilData> {
    return this.enqueue(async () => structuredClone(this.data));
  }

  update<T>(change: (data: CouncilData) => T): Promise<T> {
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

export class FileCouncilStore implements CouncilStore {
  queue: Promise<void> = Promise.resolve();
  filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  read(): Promise<CouncilData> {
    return this.enqueue(() => this.load());
  }

  update<T>(change: (data: CouncilData) => T): Promise<T> {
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

  async load(): Promise<CouncilData> {
    let text: string;
    try {
      const info = await stat(this.filePath);
      if (!info.isFile() || info.size > MAX_FILE_BYTES) throw new CouncilError('unavailable');
      text = await readFile(this.filePath, 'utf8');
    } catch (error) {
      if (isMissingFile(error)) return emptyCouncilData();
      if (error instanceof CouncilError) throw error;
      throw new CouncilError('unavailable');
    }

    try {
      const parsed = JSON.parse(text) as CouncilData;
      if (parsed?.version !== 1 || !Array.isArray(parsed.sittings) || !parsed.sittings.every(isSitting)) {
        throw new CouncilError('unavailable');
      }
      return parsed;
    } catch (error) {
      if (error instanceof CouncilError) throw error;
      throw new CouncilError('unavailable');
    }
  }

  async save(data: CouncilData): Promise<void> {
    const directory = path.dirname(this.filePath);
    await mkdir(directory, { recursive: true });
    const temp = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    await rename(temp, this.filePath);
  }
}

function isRemark(value: unknown): value is CouncilRemark {
  if (!value || typeof value !== 'object') return false;
  const remark = value as CouncilRemark;
  return (
    typeof remark.thinkerId === 'string' &&
    typeof remark.name === 'string' &&
    remark.label === 'AI interpretation' &&
    typeof remark.body === 'string'
  );
}

function isSitting(value: unknown): value is CouncilSitting {
  if (!value || typeof value !== 'object') return false;
  const sitting = value as CouncilSitting;
  return (
    typeof sitting.id === 'string' &&
    typeof sitting.postId === 'string' &&
    typeof sitting.askedById === 'string' &&
    typeof sitting.createdAt === 'string' &&
    Array.isArray(sitting.remarks) &&
    sitting.remarks.every(isRemark)
  );
}

function isMissingFile(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
}

// Local preview file only. A custom path must stay under .local or the OS temp directory.
export function resolveCouncilDataFile(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): string {
  const fallback = path.join(cwd, '.local', 'council-addon.json');
  const custom = env.COUNCIL_ADDON_DATA_FILE?.trim();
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
