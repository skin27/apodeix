import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Report } from '../report.ts';

export interface SavedReport {
  id: string;
  createdAt: string;
  seconds: number;
  text: string;
  report: Report;
}

/** Raise this when the check gets better, so that a text is checked again instead of reopening an outdated report. */
const CHECKER = 2;
const ID = /^\d+-[0-9a-f]{16}$/;

function hashOf(text: string): string {
  return createHash('sha256').update(`${CHECKER}\n${text.replace(/\r\n/g, '\n').trim()}`).digest('hex').slice(0, 16);
}

export function createStore(folder: string) {
  /** Newest first. The file name starts with the time and ends with a hash of the text. */
  async function ids(): Promise<string[]> {
    const files = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    return files
      .filter((file) => file.endsWith('.json'))
      .map((file) => file.slice(0, -'.json'.length))
      .filter((id) => ID.test(id))
      .sort((a, b) => parseInt(b) - parseInt(a));
  }

  async function load(id: string): Promise<SavedReport | null> {
    if (!ID.test(id)) return null;
    try {
      return JSON.parse(await readFile(join(folder, `${id}.json`), 'utf8'));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  return {
    load,

    async save(text: string, seconds: number, report: Report): Promise<string> {
      const now = new Date();
      const id = `${now.getTime()}-${hashOf(text)}`;
      const saved: SavedReport = { id, createdAt: now.toISOString(), seconds, text, report };
      const file = join(folder, `${id}.json`);
      await mkdir(folder, { recursive: true });
      await writeFile(`${file}.part`, JSON.stringify(saved, null, 2));
      await rename(`${file}.part`, file);
      return id;
    },

    async latestFor(text: string): Promise<string | null> {
      const hash = hashOf(text);
      return (await ids()).find((id) => id.endsWith(`-${hash}`)) ?? null;
    },

    async recent(limit: number): Promise<SavedReport[]> {
      const reports = await Promise.all((await ids()).slice(0, limit).map(load));
      return reports.filter((report) => report !== null);
    },
  };
}

export const store = createStore('reports/saved');
