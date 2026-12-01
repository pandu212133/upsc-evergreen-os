import Dexie, { type Table } from 'dexie';

export type GsPaper = 'GS-I' | 'GS-II' | 'GS-III' | 'GS-IV' | 'Prelims' | 'Essay';

export interface McqItem {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
}

export interface MainsFramework {
  introHook: string;
  coreArguments: string[];
  dataAndCases: string[];
  challenges: string[];
  wayForward: string[];
  modelAnswer150: string;
}

export interface SourceLink {
  title: string;
  url: string;
  addedAt: string;
}

export interface EvergreenNote {
  id: string;
  title: string;
  gsPaper: GsPaper;
  syllabusTopic: string;
  seedKeywords: string[];
  prelimsFacts: string[];
  mcqs: McqItem[];
  mainsFramework: MainsFramework;
  valueAdd: string[];
  sources: SourceLink[];
  interlinks: string[];
  createdAt: string;
  updatedAt: string;
  nextReviewAt: string;
  reviewIntervalDays: number;
  revisionCount: number;
}

export interface DigestCluster {
  clusterId: string;
  canonicalTitle: string;
  gsPaper: GsPaper;
  syllabusTopic: string;
  relevanceScore: number;
  seedKeywords: string[];
  interlinks: string[];
  items: Array<{
    id: string;
    title: string;
    summary: string;
    url: string;
    source: string;
    publishedAt: string;
  }>;
}

class UpscEvergreenDb extends Dexie {
  notes!: Table<EvergreenNote, string>;
  digest!: Table<DigestCluster, string>;

  constructor() {
    super('UpscEvergreenOsDb');
    this.version(1).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
    });
  }
}

export const db = new UpscEvergreenDb();

export function computeInterlinks(target: EvergreenNote, allNotes: EvergreenNote[]): string[] {
  const targetSeeds = new Set(target.seedKeywords.map((s) => s.toLowerCase()));
  const links: string[] = [];
  for (const other of allNotes) {
    if (other.id === target.id) continue;
    const shared = other.seedKeywords.filter((s) => targetSeeds.has(s.toLowerCase()));
    if (shared.length >= 2) {
      links.push(other.id);
    }
  }
  return links;
}

/**
 * Merges new synthesized content into an existing Evergreen Note (if matching title/topic)
 * or creates a new note with deduplicated facts, arguments, and sources.
 */
export async function upsertEvergreenNote(incoming: Omit<EvergreenNote, 'id' | 'createdAt' | 'updatedAt' | 'nextReviewAt' | 'reviewIntervalDays' | 'revisionCount' | 'interlinks'>): Promise<EvergreenNote> {
  const all = await db.notes.toArray();
  const normalizedTitle = incoming.title.trim().toLowerCase();
  const existing = all.find(
    (n) =>
      n.title.trim().toLowerCase() === normalizedTitle ||
      (n.gsPaper === incoming.gsPaper &&
        n.seedKeywords.filter((k) => incoming.seedKeywords.includes(k)).length >= 3)
  );

  const now = new Date().toISOString();
  const dedup = (arr: string[]) => Array.from(new Set(arr.map((s) => s.trim()).filter(Boolean)));

  if (existing) {
    const updated: EvergreenNote = {
      ...existing,
      prelimsFacts: dedup([...existing.prelimsFacts, ...incoming.prelimsFacts]),
      mcqs: [...existing.mcqs, ...incoming.mcqs].slice(0, 8),
      mainsFramework: {
        introHook: incoming.mainsFramework.introHook || existing.mainsFramework.introHook,
        coreArguments: dedup([...existing.mainsFramework.coreArguments, ...incoming.mainsFramework.coreArguments]),
        dataAndCases: dedup([...existing.mainsFramework.dataAndCases, ...incoming.mainsFramework.dataAndCases]),
        challenges: dedup([...existing.mainsFramework.challenges, ...incoming.mainsFramework.challenges]),
        wayForward: dedup([...existing.mainsFramework.wayForward, ...incoming.mainsFramework.wayForward]),
        modelAnswer150: incoming.mainsFramework.modelAnswer150 || existing.mainsFramework.modelAnswer150,
      },
      valueAdd: dedup([...existing.valueAdd, ...incoming.valueAdd]),
      sources: [
        ...existing.sources,
        ...incoming.sources.filter((s) => !existing.sources.some((e) => e.url === s.url)),
      ],
      seedKeywords: dedup([...existing.seedKeywords, ...incoming.seedKeywords]),
      updatedAt: now,
    };
    updated.interlinks = computeInterlinks(updated, all);
    await db.notes.put(updated);
    return updated;
  }

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const created: EvergreenNote = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ...incoming,
    prelimsFacts: dedup(incoming.prelimsFacts),
    valueAdd: dedup(incoming.valueAdd),
    interlinks: [],
    createdAt: now,
    updatedAt: now,
    nextReviewAt: tomorrow,
    reviewIntervalDays: 1,
    revisionCount: 0,
  };
  created.interlinks = computeInterlinks(created, all);
  await db.notes.put(created);
  return created;
}

export async function exportFullBackupJson(): Promise<string> {
  const notes = await db.notes.toArray();
  return JSON.stringify(
    {
      app: 'UPSC Evergreen OS',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      notes,
    },
    null,
    2
  );
}

export async function importFullBackupJson(jsonText: string): Promise<number> {
  const parsed = JSON.parse(jsonText) as { notes?: EvergreenNote[] };
  if (!Array.isArray(parsed.notes)) {
    throw new Error('Invalid backup JSON: missing notes array.');
  }
  await db.notes.bulkPut(parsed.notes);
  return parsed.notes.length;
}
