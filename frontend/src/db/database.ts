import Dexie, { type Table } from 'dexie';
import type { CoverageReport, DocumentChunk } from '../engines/extractor';
import { createInitialFlashcard, type FlashcardRecord } from '../engines/fsrsEngine';
import type { MainsEvaluationResult } from '../engines/mainsEngine';
import type { MistakeCategory } from '../engines/prelimsEngine';

export interface MainsAnswerRecord {
  id: string;
  question: string;
  wordLimit: 150 | 250;
  wordCount: number;
  answerText: string;
  evaluation: MainsEvaluationResult;
  createdAt: string;
}
import { VERIFIED_PYQ_SEEDS, type PyqRecord } from './pyqs';
import { matchSyllabusNodes, OFFICIAL_SYLLABUS, type ExamTrack } from './syllabus';

export interface MistakeRecord {
  id: string;
  question: string;
  topic: string;
  category: MistakeCategory;
  selectedOption: string;
  correctOption: string;
  explanation: string;
  remediated: boolean;
  createdAt: string;
}

export interface MockSessionRecord {
  id: string;
  mode: string;
  total: number;
  correct: number;
  wrong: number;
  skipped: number;
  netMarks: number;
  accuracyPct: number;
  luckyGuesses: number;
  overconfidenceErrors: number;
  completedAt: string;
}

export interface DocumentJob {
  id: string;
  filename: string;
  chunks: DocumentChunk[];
  coverage: CoverageReport;
  completedChunkIndices: number[];
  status: 'ready' | 'synthesizing' | 'paused' | 'completed' | 'failed';
  lastError?: string;
  updatedAt: string;
}

export type GsPaper = 'GS-I' | 'GS-II' | 'GS-III' | 'GS-IV' | 'Prelims' | 'Essay';
export type ConfidenceLevel = 'certain' | 'probable' | 'guessed';

export interface McqAttempt {
  id: string;
  noteId: string;
  question: string;
  selectedIndex: number;
  correctIndex: number;
  isCorrect: boolean;
  confidence: ConfidenceLevel;
  timestamp: string;
}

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

export type ClaimVerificationStatus = 'verified-primary' | 'verified-secondary' | 'snippet-only';

export interface ClaimRecord {
  id: string;
  noteId: string;
  statement: string;
  sourceTitle: string;
  sourceUrl: string;
  publishedDate: string;
  verificationStatus: ClaimVerificationStatus;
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
  claims?: ClaimRecord[];
  interlinks: string[];
  syllabusNodeIds?: string[];
  examLens?: ExamTrack;
  appscContext?: string;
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
  attempts!: Table<McqAttempt, string>;
  pyqs!: Table<PyqRecord, string>;
  processingJobs!: Table<DocumentJob, string>;
  claims!: Table<ClaimRecord, string>;
  mistakes!: Table<MistakeRecord, string>;
  mockSessions!: Table<MockSessionRecord, string>;
  mainsAnswers!: Table<MainsAnswerRecord, string>;
  flashcards!: Table<FlashcardRecord, string>;

  constructor() {
    super('UpscEvergreenOsDb');
    this.version(1).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
    });
    this.version(2).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
      attempts: 'id, noteId, isCorrect, confidence, timestamp',
    });
    this.version(3).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
      attempts: 'id, noteId, isCorrect, confidence, timestamp',
      pyqs: 'id, type, year, syllabusNodeId',
    });
    this.version(4).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
      attempts: 'id, noteId, isCorrect, confidence, timestamp',
      pyqs: 'id, type, year, syllabusNodeId',
      processingJobs: 'id, status, updatedAt',
    });
    this.version(5).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
      attempts: 'id, noteId, isCorrect, confidence, timestamp',
      pyqs: 'id, type, year, syllabusNodeId',
      processingJobs: 'id, status, updatedAt',
      claims: 'id, noteId, verificationStatus',
    });
    this.version(6).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
      attempts: 'id, noteId, isCorrect, confidence, timestamp',
      pyqs: 'id, type, year, syllabusNodeId',
      processingJobs: 'id, status, updatedAt',
      claims: 'id, noteId, verificationStatus',
      mistakes: 'id, category, remediated, createdAt',
      mockSessions: 'id, mode, completedAt',
    });
    this.version(7).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
      attempts: 'id, noteId, isCorrect, confidence, timestamp',
      pyqs: 'id, type, year, syllabusNodeId',
      processingJobs: 'id, status, updatedAt',
      claims: 'id, noteId, verificationStatus',
      mistakes: 'id, category, remediated, createdAt',
      mockSessions: 'id, mode, completedAt',
      mainsAnswers: 'id, wordLimit, createdAt',
    });
    this.version(8).stores({
      notes: 'id, gsPaper, syllabusTopic, updatedAt, nextReviewAt',
      digest: 'clusterId, gsPaper, relevanceScore',
      attempts: 'id, noteId, isCorrect, confidence, timestamp',
      pyqs: 'id, type, year, syllabusNodeId',
      processingJobs: 'id, status, updatedAt',
      claims: 'id, noteId, verificationStatus',
      mistakes: 'id, category, remediated, createdAt',
      mockSessions: 'id, mode, completedAt',
      mainsAnswers: 'id, wordLimit, createdAt',
      flashcards: 'id, noteId, subject, dueAt',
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
export function classifySourceAuthority(url: string, isFullFetch = true): ClaimVerificationStatus {
  if (!isFullFetch) return 'snippet-only';
  const lower = url.toLowerCase();
  if (
    lower.includes('.gov.in') ||
    lower.includes('.nic.in') ||
    lower.includes('rbi.org.in') ||
    lower.includes('prsindia.org') ||
    lower.includes('un.org')
  ) {
    return 'verified-primary';
  }
  return 'verified-secondary';
}

export async function upsertEvergreenNote(
  incoming: Omit<
    EvergreenNote,
    'id' | 'createdAt' | 'updatedAt' | 'nextReviewAt' | 'reviewIntervalDays' | 'revisionCount' | 'interlinks'
  > & { isFullSourceFetch?: boolean }
): Promise<EvergreenNote> {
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

  const matchedNodes = matchSyllabusNodes(
    `${safeTitle} ${incoming.syllabusTopic || ''} ${safeSeeds.join(' ')} ${safePrelims.join(' ')}`
  );
  const autoNodeIds = matchedNodes.map((n) => n.id);
  const autoAppsc = matchedNodes.find((n) => n.appscExtension)?.appscExtension;
  const autoLens: ExamTrack =
    matchedNodes.some((n) => n.exam === 'BOTH')
      ? 'BOTH'
      : matchedNodes.some((n) => n.exam === 'APPSC')
      ? 'APPSC'
      : 'UPSC';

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

  const buildClaims = (noteId: string): ClaimRecord[] => {
    const primarySource = safeSources[0] || {
      title: safeTitle,
      url: 'local://study-material',
      addedAt: now,
    };
    const status = classifySourceAuthority(
      primarySource.url,
      incoming.isFullSourceFetch !== false
    );
    return [...safePrelims, ...safeMains.dataAndCases].map((stmt, idx) => ({
      id: `clm-${noteId}-${idx}-${Math.abs(stmt.length * 31)}`,
      noteId,
      statement: stmt,
      sourceTitle: primarySource.title,
      sourceUrl: primarySource.url,
      publishedDate: now.slice(0, 10),
      verificationStatus: status,
    }));
  };

  if (existing) {
    const newClaims = buildClaims(existing.id);
    const mergedClaims = [
      ...(existing.claims || []),
      ...newClaims.filter(
        (nc) => !(existing.claims || []).some((ec) => ec.statement === nc.statement)
      ),
    ];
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
      claims: mergedClaims,
      seedKeywords: dedup([...(existing.seedKeywords || []), ...safeSeeds]),
      syllabusNodeIds: dedup([...(existing.syllabusNodeIds || []), ...autoNodeIds]),
      examLens: existing.examLens || autoLens,
      appscContext: existing.appscContext || autoAppsc,
      updatedAt: now,
    };
    updated.interlinks = computeInterlinks(updated, all);
    await db.notes.put(updated);
    if (mergedClaims.length > 0) await db.claims.bulkPut(mergedClaims);
    await syncFlashcardsForNote(updated);
    await syncBidirectionalLinks(updated);
    return updated;
  }

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const noteId = `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const initialClaims = buildClaims(noteId);
  const created: EvergreenNote = {
    id: noteId,
    title: safeTitle,
    gsPaper: incoming.gsPaper || 'Prelims',
    syllabusTopic: incoming.syllabusTopic || 'Current Affairs & Policy',
    seedKeywords: safeSeeds,
    prelimsFacts: safePrelims,
    mcqs: dedupMcqs([], safeMcqs),
    mainsFramework: safeMains,
    valueAdd: safeValueAdd,
    sources: safeSources,
    claims: initialClaims,
    interlinks: [],
    syllabusNodeIds: autoNodeIds,
    examLens: autoLens,
    appscContext: autoAppsc,
    createdAt: now,
    updatedAt: now,
    nextReviewAt: tomorrow,
    reviewIntervalDays: 1,
    revisionCount: 0,
  };
  created.interlinks = computeInterlinks(created, all);
  await db.notes.put(created);
  if (initialClaims.length > 0) await db.claims.bulkPut(initialClaims);
  await syncFlashcardsForNote(created);
  await syncBidirectionalLinks(created);
  return created;
}

export async function syncFlashcardsForNote(note: EvergreenNote): Promise<number> {
  const existing = await db.flashcards.where('noteId').equals(note.id).toArray();
  const existingBacks = new Set(existing.map((c) => c.back));
  const candidates: Array<{ front: string; back: string }> = [
    ...(note.prelimsFacts || []).map((f, i) => ({
      front: `${note.title} (${note.gsPaper}) — Key Prelims Fact #${i + 1}?`,
      back: f,
    })),
    ...(note.mainsFramework?.dataAndCases || []).map((d, i) => ({
      front: `${note.title} — Committee / Data / SC Case #${i + 1}?`,
      back: d,
    })),
  ];

  const toAdd = candidates
    .filter((c) => c.back && !existingBacks.has(c.back))
    .map((c, idx) =>
      createInitialFlashcard({
        id: `fc-${note.id}-${existing.length + idx}-${Math.abs(c.back.length * 17)}`,
        noteId: note.id,
        subject: `${note.gsPaper} · ${note.syllabusTopic}`,
        front: c.front,
        back: c.back,
      })
    );

  if (toAdd.length > 0) {
    await db.flashcards.bulkPut(toAdd);
  }
  return toAdd.length;
}

export async function syncAllNoteFlashcards(): Promise<number> {
  const notes = await db.notes.toArray();
  let added = 0;
  for (const n of notes) {
    added += await syncFlashcardsForNote(n);
  }
  return added;
}

export async function getAllOfficialPyqs(): Promise<PyqRecord[]> {
  const custom = await db.pyqs.toArray();
  const map = new Map<string, PyqRecord>();
  for (const p of VERIFIED_PYQ_SEEDS) map.set(p.id, p);
  for (const p of custom) map.set(p.id, p);
  return Array.from(map.values()).sort((a, b) => b.year - a.year);
}

export async function importOfficialPyqsJson(jsonText: string): Promise<number> {
  const parsed = JSON.parse(jsonText) as unknown[];
  if (!Array.isArray(parsed)) {
    throw new Error('PYQ import must be a JSON array of official question records.');
  }
  const valid: PyqRecord[] = parsed.map((item, i) => {
    const r = item as Partial<PyqRecord>;
    if (!r.id || !r.question || !r.year || !r.type || !r.syllabusNodeId) {
      throw new Error(`PYQ entry #${i + 1} missing required fields (id, type, year, syllabusNodeId, question).`);
    }
    return {
      ...r,
      conceptKeywords: Array.isArray(r.conceptKeywords) ? r.conceptKeywords : [],
      officialKeyNote: r.officialKeyNote || '',
      isOfficial: true,
    } as PyqRecord;
  });
  await db.pyqs.bulkPut(valid);
  return valid.length;
}

export async function recordMcqAttempt(params: {
  noteId: string;
  question: string;
  selectedIndex: number;
  correctIndex: number;
  confidence: ConfidenceLevel;
}): Promise<McqAttempt> {
  const attempt: McqAttempt = {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    noteId: params.noteId,
    question: params.question,
    selectedIndex: params.selectedIndex,
    correctIndex: params.correctIndex,
    isCorrect: params.selectedIndex === params.correctIndex,
    confidence: params.confidence,
    timestamp: new Date().toISOString(),
  };
  await db.attempts.put(attempt);
  return attempt;
}

export interface SubjectMastery {
  subject: string;
  nodeCount: number;
  coveredNodes: number;
  accuracyPct: number;
  masteryPct: number;
}

export function computeSubjectMastery(
  notes: EvergreenNote[],
  attempts: McqAttempt[],
  examFilter: ExamTrack = 'BOTH'
): SubjectMastery[] {
  const relevantNodes = OFFICIAL_SYLLABUS.filter(
    (n) => examFilter === 'BOTH' || n.exam === 'BOTH' || n.exam === examFilter
  );
  const bySubject = new Map<string, typeof relevantNodes>();
  for (const node of relevantNodes) {
    const arr = bySubject.get(node.subject) || [];
    arr.push(node);
    bySubject.set(node.subject, arr);
  }

  const out: SubjectMastery[] = [];
  for (const [subject, nodes] of bySubject.entries()) {
    const nodeIds = new Set(nodes.map((n) => n.id));
    const subjectNotes = notes.filter((note) =>
      (note.syllabusNodeIds || []).some((id) => nodeIds.has(id))
    );
    const coveredSet = new Set<string>();
    let totalRevisions = 0;
    for (const note of subjectNotes) {
      totalRevisions += note.revisionCount || 0;
      for (const id of note.syllabusNodeIds || []) {
        if (nodeIds.has(id)) coveredSet.add(id);
      }
    }

    const noteIds = new Set(subjectNotes.map((n) => n.id));
    const subjectAttempts = attempts.filter((a) => noteIds.has(a.noteId));
    const correctCount = subjectAttempts.filter((a) => a.isCorrect).length;
    const accuracyPct =
      subjectAttempts.length > 0 ? Math.round((correctCount / subjectAttempts.length) * 100) : 0;

    // Mastery = 50% MCQ accuracy + 30% syllabus coverage + 20% revision consistency (never just reading)
    const coveragePct = nodes.length > 0 ? (coveredSet.size / nodes.length) * 100 : 0;
    const revisionScore = Math.min(100, totalRevisions * 20);
    const masteryPct = Math.round(accuracyPct * 0.5 + coveragePct * 0.3 + revisionScore * 0.2);

    out.push({
      subject,
      nodeCount: nodes.length,
      coveredNodes: coveredSet.size,
      accuracyPct,
      masteryPct,
    });
  }

  return out.sort((a, b) => a.masteryPct - b.masteryPct);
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
