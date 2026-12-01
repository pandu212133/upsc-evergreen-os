# UPSC Evergreen OS — Architecture

## Overview
A zero-mandatory-cost, local-first Progressive Web Application (PWA) built for UPSC CSE aspirants combining **AIR-1 Syllabus-First Note Architecture** with **Cloudflare Workers + NVIDIA NIM + IndexedDB**.

## Components
1. **Cloudflare Worker Gateway (`gateway/`)**
   - `GET /`, `GET /health`, `GET /api/providers`
   - `GET /api/digest`, `POST /api/digest/sync` + 6-hour Cron (`0 */6 * * *`) backed by `APP_KV`
   - `GET /api/models`, `POST /api/test`, `POST /api/chat` (NVIDIA NIM BYOK / optional Gateway Token, `<think>` stripping, JSON truncation recovery, bounded exponential backoff + jitter)
   - `POST /api/fetch` (strict SSRF protection: HTTPS-only, RFC1918/localhost/metadata blocking, manual redirect validation, `<UNTRUSTED_DATA>` wrapping)
   - `POST /api/search` (zero-key Wikipedia, OpenAlex, Crossref, arXiv, Europe PMC)
2. **React + Vite PWA (`frontend/`)**
   - **Dexie.js (IndexedDB)** for Evergreen Notes, spaced-repetition intervals, and full JSON backup/restore
   - **Web Crypto Vault**: `PBKDF2-SHA-256` (150,000 iterations) + `AES-GCM-256`
   - **PDF & OCR Engine**: `pdfjs-dist` multi-column reading order + `tesseract.js` OCR fallback
   - **Export Engine**: Vector A4 PDF (`jsPDF` with `Rs.` sanitization, `ensureSpace()`, clickable links, `Page X of Y`), DOCX, Markdown, Apple Notes Share Sheet, CSV.
