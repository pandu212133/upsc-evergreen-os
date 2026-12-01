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
  const dedup = (arr?: string[]) =>
    Array.from(
      new Set(
        (Array.isArray(arr) ? arr : [])
          .map((s) => (typeof s === 'string' ? s.trim() : ''))
          .filter(Boolean)
      )
    );

  const safeTitle = (typeof incoming.title === 'string' ? incoming.title.trim() : '') || 'Untitled UPSC Note';
  const safeSeeds = dedup(incoming.seedKeywords);
  const safePrelims = dedup(incoming.prelimsFacts);
  const safeMcqs = Array.isArray(incoming.mcqs) ? incoming.mcqs : [];
  const safeValueAdd = dedup(incoming.valueAdd);
  const safeSources = Array.isArray(incoming.sources) ? incoming.sources : [];
  const safeMains: MainsFramework = {
    introHook: typeof incoming.mainsFramework?.introHook === 'string' ? incoming.mainsFramework.introHook.trim() : '',
    coreArguments: dedup(incoming.mainsFramework?.coreArguments),
    dataAndCases: dedup(incoming.mainsFramework?.dataAndCases),
    challenges: dedup(incoming.mainsFramework?.challenges),
    wayForward: dedup(incoming.mainsFramework?.wayForward),
    modelAnswer150:
      typeof incoming.mainsFramework?.modelAnswer150 === 'string' ? incoming.mainsFramework.modelAnswer150.trim() : '',
  };

  const normalizedTitle = safeTitle.toLowerCase();
  const existing = all.find(
    (n) =>
      (n.title || '').trim().toLowerCase() === normalizedTitle ||
      (n.gsPaper === incoming.gsPaper &&
        (n.seedKeywords || []).filter((k) => safeSeeds.includes(k)).length >= 3)
  );

  const now = new Date().toISOString();

  const dedupMcqs = (a: McqItem[], b: McqItem[]): McqItem[] => {
    const seen = new Set<string>();
    const out: McqItem[] = [];
    for (const q of [...a, ...b]) {
      const key = (q.question || '').trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(q);
    }
    return out;
  };

  const syncBidirectionalLinks = async (saved: EvergreenNote) => {
    for (const linkedId of saved.interlinks) {
      const peer = all.find((x) => x.id === linkedId);
      if (peer && !peer.interlinks.includes(saved.id)) {
        await db.notes.update(peer.id, { interlinks: [...peer.interlinks, saved.id] });
      }
    }
  };

  if (existing) {
    const updated: EvergreenNote = {
      ...existing,
      prelimsFacts: dedup([...(existing.prelimsFacts || []), ...safePrelims]),
      mcqs: dedupMcqs(existing.mcqs || [], safeMcqs),
      mainsFramework: {
        introHook: safeMains.introHook || existing.mainsFramework?.introHook || '',
        coreArguments: dedup([...(existing.mainsFramework?.coreArguments || []), ...safeMains.coreArguments]),
        dataAndCases: dedup([...(existing.mainsFramework?.dataAndCases || []), ...safeMains.dataAndCases]),
        challenges: dedup([...(existing.mainsFramework?.challenges || []), ...safeMains.challenges]),
        wayForward: dedup([...(existing.mainsFramework?.wayForward || []), ...safeMains.wayForward]),
        modelAnswer150: safeMains.modelAnswer150 || existing.mainsFramework?.modelAnswer150 || '',
      },
      valueAdd: dedup([...(existing.valueAdd || []), ...safeValueAdd]),
      sources: [
        ...(existing.sources || []),
        ...safeSources.filter((s) => !(existing.sources || []).some((e) => e.url === s.url)),
      ],
      seedKeywords: dedup([...(existing.seedKeywords || []), ...safeSeeds]),
      updatedAt: now,
    };
    updated.interlinks = computeInterlinks(updated, all);
    await db.notes.put(updated);
    await syncBidirectionalLinks(updated);
    return updated;
  }

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const created: EvergreenNote = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: safeTitle,
    gsPaper: incoming.gsPaper || 'Prelims',
    syllabusTopic: incoming.syllabusTopic || 'Current Affairs & Policy',
    seedKeywords: safeSeeds,
    prelimsFacts: safePrelims,
    mcqs: dedupMcqs([], safeMcqs),
    mainsFramework: safeMains,
    valueAdd: safeValueAdd,
    sources: safeSources,
    interlinks: [],
    createdAt: now,
    updatedAt: now,
    nextReviewAt: tomorrow,
    reviewIntervalDays: 1,
    revisionCount: 0,
  };
  created.interlinks = computeInterlinks(created, all);
  await db.notes.put(created);
  await syncBidirectionalLinks(created);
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

export function validateBackupPayload(jsonText: string): EvergreenNote[] {
  const parsed = JSON.parse(jsonText) as { notes?: unknown[] };
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.notes)) {
    throw new Error('Invalid backup JSON: missing notes array.');
  }
  const validated: EvergreenNote[] = [];
  for (const item of parsed.notes) {
    if (!item || typeof item !== 'object') {
      throw new Error('Invalid backup JSON: malformed note entry.');
    }
    const n = item as Partial<EvergreenNote>;
    if (
      typeof n.id !== 'string' ||
      !n.id.trim() ||
      typeof n.title !== 'string' ||
      !n.title.trim() ||
      typeof n.gsPaper !== 'string' ||
      !Array.isArray(n.prelimsFacts) ||
      !n.mainsFramework ||
      typeof n.mainsFramework !== 'object'
    ) {
      throw new Error(`Invalid backup JSON: note "${n.title || n.id || 'unknown'}" failed schema validation.`);
    }
    validated.push(n as EvergreenNote);
  }
  return validated;
}

export async function importFullBackupJson(jsonText: string): Promise<number> {
  const validated = validateBackupPayload(jsonText);
  const snapshot = await db.notes.toArray();
  try {
    await db.notes.bulkPut(validated);
    return validated.length;
  } catch (err) {
    await db.notes.clear();
    if (snapshot.length > 0) {
      await db.notes.bulkPut(snapshot);
    }
    throw err;
  }
}
