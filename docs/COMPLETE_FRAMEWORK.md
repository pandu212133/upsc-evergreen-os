# UPSC Evergreen OS 2.0 — Complete Application Framework

This document describes the complete, current production architecture of **UPSC Evergreen OS 2.0** (`https://pandu212133.github.io/upsc-evergreen-os/`), designed for sharing with AI engineering assistants for collaborative upgrades.

---

## 1. High-Level Stack & Deployment
- **Cost Model:** Zero mandatory cost.
- **Frontend:** React 19 + TypeScript + Vite 6 + `vite-plugin-pwa` (Workbox `NetworkFirst` app-shell caching), hosted on **GitHub Pages** (`https://pandu212133.github.io/upsc-evergreen-os/`).
- **Backend Gateway:** **Cloudflare Workers** (TypeScript + `wrangler.jsonc`), **KV** (`APP_KV`), **6-hour Cron** (`0 */6 * * *`), hosted at `https://upsc-evergreen-gateway.pandu-harry.workers.dev`.
- **AI Inference:** **NVIDIA NIM** (`https://integrate.api.nvidia.com/v1`) via Mode A (**BYOK** encrypted locally with `PBKDF2-SHA-256` 150,000 iterations + `AES-GCM-256`) or Mode B (optional `X-Gateway-Token`).
- **Local-First Persistence:** **IndexedDB** via **Dexie.js** (Schema v8, 9 object stores) + full JSON backup/restore with schema validation and rollback.

---

## 2. Repository File Structure

```text
upsc-evergreen-os/
├── .github/workflows/
│   ├── ci.yml                  # Typechecks + Vitest (gateway & frontend) + Vite build
│   └── deploy-pages.yml        # GitHub Pages build (VITE_BASE_PATH=/<repo>/) & deploy
├── docs/
│   ├── ARCHITECTURE.md
│   └── COMPLETE_FRAMEWORK.md   # This framework specification
├── gateway/
│   ├── wrangler.jsonc          # KV (APP_KV), Cron (0 */6 * * *), compatibility_date
│   ├── src/
│   │   ├── index.ts            # Router, CORS, KV rate limiting, API endpoints
│   │   ├── nim.ts              # NIM model discovery (chat-only filter), 4xx/5xx diagnostics, backoff, JSON recovery
│   │   ├── rss.ts              # 10 direct RSS feeds, English-only filter, word-boundary GS classifier, 12h IST briefing
│   │   ├── search.ts           # Zero-key adapters (govin, prs, sc, appsc, wikipedia, openalex, crossref, arxiv, europepmc)
│   │   └── ssrf.ts             # HTTPS-only SSRF guard, manual redirects, streaming 1.5MB cap, <UNTRUSTED_DATA> wrapping
│   └── tests/gateway.test.ts   # 13 unit/integration tests
└── frontend/
    ├── vite.config.ts          # PWA manifest + Workbox NetworkFirst
    └── src/
        ├── App.tsx             # 7-tab shell (Today, Digest, Notes, Clip/PDF, Practice, Research, 12h Brief) + Vault pill
        ├── styles/app.css      # iPhone 16 Pro Max safe-area, 16px+ inputs, light/dark/system, font scaling
        ├── db/
        │   ├── database.ts     # Dexie v8 (9 tables), incremental merge, bidirectional interlinks, mastery math
        │   ├── syllabus.ts     # Hierarchical UPSC CSE + APPSC Group 1 syllabus tree
        │   ├── pyqs.ts         # Verified official PYQ seed bank (isOfficial: true) + reverse PYQ mapper
        │   └── geoAtlas.ts     # Strategic geography atlas (chokepoints, rivers, wetlands, AP projects) + daily time allocator
        ├── engines/
        │   ├── vault.ts        # Web Crypto PBKDF2-SHA-256 + AES-GCM-256 key vault
        │   ├── aiEngine.ts     # Structured synthesis, snake_case/camelCase normalization, strict MCQ/note validation
        │   ├── extractor.ts    # Full-PDF per-page extractor + per-page Tesseract.js OCR fallback + coverage report
        │   ├── prelimsEngine.ts# Timed UPSC/CSAT scoring (+2/-0.66), mistake diagnosis, Trap File
        │   ├── mainsEngine.ts  # 15-mark 8-criterion Mains rubric evaluation
        │   ├── fsrsEngine.ts   # FSRS-style adaptive stability/difficulty flashcard scheduler
        │   ├── exportEngine.ts # Vector A4 PDF (jsPDF), Word (.docx), Markdown, Apple Notes Share Sheet, CSV
        │   └── frontend.test.ts# 14 unit tests
        └── pages/
            ├── TodayPage.tsx   # Daily Mission KPIs, 4h/6h/8h/12h Allocator, Geo/Map quiz
            ├── DigestPage.tsx  # 6h synced clusters, GS & Yield sorting, Reverse PYQ & Map tags, Merge to Note
            ├── NotesPage.tsx   # Evergreen Notes, Syllabus Mastery Tree, Official PYQs, Evidence Ledger, Undo Delete
            ├── ClipperPage.tsx # SSRF-safe URL fetch, full-PDF/OCR upload, Resumable Document Queue
            ├── RecallPage.tsx  # FSRS Flashcards, Timed Prelims/CSAT Mock, Mains Answer Lab (OCR), Mistake & Trap File, Export
            ├── ResearchPage.tsx# 9 public/govt search adapters + automatic full-source fetch
            ├── BriefingPage.tsx# 12h IST window (6AM-6PM / 6PM-6AM), Min Yield, checkboxes, Headlines vs Detailed AI PDF/Word
            └── SettingsPage.tsx# BYOK Vault, Gateway Token, Live Model Discovery, Exam Track (UPSC/APPSC/BOTH), Theme/Font
```

---

## 3. Cloudflare Worker API Contract (`gateway/src/index.ts`)

| Endpoint | Method | Purpose | Guardrails |
|---|---|---|---|
| `/` | `GET` | Status/launch HTML or JSON | — |
| `/health` | `GET` | Health + `kvBound` + version | — |
| `/api/providers` | `GET` | Lists AI modes, RSS feeds, search adapters | — |
| `/api/digest` | `GET` | Returns cached KV digest (or live fetch) | Preserves last valid KV on failure |
| `/api/digest/sync` | `POST` | Forces live RSS refresh across 10 feeds | Rate limit: 6 req/min/IP |
| `/api/briefing` | `POST` | `{ date: "YYYY-MM-DD", window: "06-18" \| "18-06" }` | Rate limit: 12 req/min/IP; strict IST window |
| `/api/models` | `GET` | Discovers active NVIDIA NIM chat models | Filters out embed/rerank/guard/translate/ocr |
| `/api/test` | `POST` | Verifies NIM key & reports 401/403/404/410/429/5xx | Bounded exponential backoff + jitter |
| `/api/chat` | `POST` | Chat/JSON synthesis proxy | Auto-fallback on 404/410 & 422 JSON retry |
| `/api/fetch` | `POST` | `{ url }` external content extractor | SSRF guard, manual redirects, 1.5MB stream cap, 20/min |
| `/api/search` | `POST` | `{ query, providers[] }` multi-provider search | Rate limit: 30 req/min/IP |

---

## 4. IndexedDB Schema v8 (`frontend/src/db/database.ts`)

1. **`notes`** (`EvergreenNote`): `id`, `title`, `gsPaper`, `syllabusTopic`, `seedKeywords[]`, `prelimsFacts[]`, `mcqs[]`, `mainsFramework`, `valueAdd[]`, `sources[]`, `claims[]`, `interlinks[]` (bidirectional), `syllabusNodeIds[]`, `examLens`, `appscContext`, `nextReviewAt`, `reviewIntervalDays`, `revisionCount`.
2. **`digest`** (`DigestCluster`): Cached clusters for offline reading.
3. **`attempts`** (`McqAttempt`): `noteId`, `question`, `selectedIndex`, `correctIndex`, `isCorrect`, `confidence` (`certain` | `probable` | `guessed`).
4. **`pyqs`** (`PyqRecord`): Custom imported official PYQs (`isOfficial: true`).
5. **`processingJobs`** (`DocumentJob`): Resumable chunked PDF jobs (`chunks[]`, `coverage`, `completedChunkIndices[]`, `status`).
6. **`claims`** (`ClaimRecord`): Claim-level Evidence Ledger (`statement`, `sourceTitle`, `sourceUrl`, `publishedDate`, `verificationStatus`).
7. **`mistakes`** (`MistakeRecord`): Categorized errors (`Overconfidence`, `Elimination Failure`, `Knowledge Gap`, `Lucky Guess`) + `remediated`.
8. **`mockSessions`** (`MockSessionRecord`): Timed Prelims/CSAT scores (`netMarks`, `accuracyPct`, `luckyGuesses`, `overconfidenceErrors`).
9. **`mainsAnswers`** (`MainsAnswerRecord`): Word count, answer text, 15-mark 8-criterion rubric breakdown.
10. **`flashcards`** (`FlashcardRecord`): Atomic FSRS cards (`stability`, `difficulty`, `reps`, `lapses`, `dueAt`).

---

## 5. Known Gaps & Recommended Next-Gen Upgrades (For Collaborative AI Planning)
1. **Semantic Embeddings / Vector Search:** Currently syllabus mapping & clustering use word-boundary rules + frozen seeds; adding client-side or NIM embeddings would improve semantic deduplication and contradiction detection.
2. **Full Official PYQ Dataset:** Currently ships a verified seed bank + JSON importer; needs a curated public-domain official UPSC/APPSC PYQ JSON pack (2013–2025).
3. **True Cloud Sync:** Currently uses full JSON backup/restore; adding encrypted multi-device sync (e.g., encrypted blob in Cloudflare KV/R2 or GitHub Gist) would enable seamless iPhone ↔ iPad ↔ Mac sync.
4. **Unicode/Devanagari PDF Fonts:** `jsPDF` currently sanitizes `₹` → `Rs.` and strips non-ASCII; embedding a NotoSans TTF subset would allow full Unicode PDFs.
5. **100-Page PDF Background Worker:** Moving `pdfjs-dist` + `tesseract.js` into a dedicated Web Worker would keep UI scrolling 60fps during massive PDF ingestion.
