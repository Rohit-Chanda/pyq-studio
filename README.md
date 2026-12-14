# PYQ Studio

**AI-Assisted Previous Year Question Extractor & Question Bank Platform**

PYQ Studio is a modular, open-source full-stack web platform for uploading educational PDFs (digital or scanned in English and Hindi), automatically detecting Previous Year Question (PYQ) sections across multi-page documents, reviewing and verifying questions side-by-side with source page previews, organizing private or public question banks, running MCQ practice tests, and generating clean 2-column A4 Question Paper PDFs (with Comfortaa typography and chemical formula formatting) alongside separate Answer Key PDFs.

---

## Features

- **PDF Upload Manager**: Multi-file drag-and-drop upload, `%PDF-` magic-byte & size validation, SHA-256 duplicate detection, and private per-user storage isolation.
- **Smart PYQ Detection & Layout-Aware Parsing**:
  - Supports digital selectable-text PDFs (`PyMuPDF` + `pdfplumber` fallback) and scanned/image PDFs (`OpenCV` + `Tesseract OCR` `eng` / `eng+hin`).
  - Layout-preserving bounding-box option pairing (handles 2-column grids, bare `A/B/C/D` option badges, multi-equation Chemistry statements, and unbracketed exam tags like `RRB Group-D, 11/12/2025 (Shift-1)`).
  - Defaults to **English Only** extraction (filtering out garbled legacy Hindi fonts) with optional **English + Hindi** bilingual mode.
- **Side-by-Side Question Review & Inline Bank Editing**: Review questions alongside rendered source page previews, verify answers/explanations, bulk-add to Question Banks, or edit questions inline inside any Question Bank.
- **2-Column A4 PDF Paper & Separate Answer Key Generator**: Generates 2-column A4 Question Papers in **Comfortaa** font (never exposing answers, with crisp chemical subscripts/arrows) and separate Answer Key PDFs.
- **Practice Mode, Public Library & Admin Approval**: Chapter/bank MCQ test mode, admin publication review workflow, user management, and subject/chapter taxonomy management.

---

## Architecture

```text
pyq-studio/
├── apps/
│   ├── web/                  # Next.js (App Router) + React + TypeScript + Bootstrap 5 + Lucide
│   └── api/                  # Express.js + TypeScript + Prisma + JWT + bcrypt + Multer
├── services/
│   └── pdf-worker/           # Python Worker: PyMuPDF, pdfplumber, pytesseract, OpenCV, Pillow, ReportLab
├── packages/
│   └── shared/               # Shared TypeScript DTOs & constants
├── storage/
│   ├── uploads/              # Private user-uploaded PDFs (gitignored)
│   ├── processed/            # Rendered source page previews & diagrams (gitignored)
│   └── generated/            # Exported A4 Question Papers & Answer Keys (gitignored)
├── prisma/
│   ├── schema.prisma         # PostgreSQL relational schema (16 models)
│   └── migrations/           # Prisma database migrations
├── docs/
│   └── WINDOWS_SETUP.md      # Detailed Windows 10/11 setup for PostgreSQL, Tesseract, & Hindi fonts
├── docker-compose.yml        # Optional PostgreSQL container
├── .env.example
└── package.json
```

---

## Prerequisites (100% Free & Local)

- **Node.js 20+** and `npm`
- **Python 3.11+**
- **PostgreSQL 15+** (local installation or Docker Desktop via `docker compose up -d postgres`)
- **Tesseract OCR** with English (`eng`) and optional Hindi (`hin`) language packs

See [docs/WINDOWS_SETUP.md](docs/WINDOWS_SETUP.md) for step-by-step Windows installation instructions.

---

## Quick Start (3 Local Terminals)

1. **Configure Environment**
   ```powershell
   Copy-Item .env.example .env
   ```
   Update `DATABASE_URL`, `JWT_SECRET`, and (if seeding initial accounts) `SEED_ADMIN_PASSWORD` / `SEED_USER_PASSWORD` in `.env`.

2. **Install Node Dependencies & Run Database Migrations**
   ```powershell
   npm.cmd install
   npm.cmd run prisma:generate
   npm.cmd run prisma:migrate
   npm.cmd run prisma:seed
   ```

   *(If `SEED_ADMIN_PASSWORD` / `SEED_USER_PASSWORD` are not set in `.env`, seeding creates Roles, Subjects, and Chapters only; you can register accounts via `/register` or set the `SEED_*` variables in `.env` before seeding.)*

3. **Terminal 1 — Express Backend API (`http://localhost:4000`)**
   ```powershell
   npm.cmd run dev:api
   ```

4. **Terminal 2 — Next.js Frontend (`http://localhost:3000`)**
   ```powershell
   npm.cmd run dev:web
   ```

5. **Terminal 3 — Python PDF Processing Worker**
   ```powershell
   cd services\pdf-worker
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   .\.venv\Scripts\python.exe main.py
   ```

6. **Browse Database Visually (Optional)**
   ```powershell
   npx.cmd prisma studio --schema=prisma/schema.prisma
   ```

7. **Run Silently in Background After Closing the IDE (Windows — No Console Popups)**
   ```powershell
   npm.cmd run build
   npm.cmd run bg:start
   ```
   To stop all background services later:
   ```powershell
   npm.cmd run bg:stop
   ```
   Logs are written to `logs/`. (Avoid PM2 `fork` mode on Windows if you do not want console windows popping up on restart.)

---

## Building & Testing

```powershell
# Build all TypeScript packages (shared, api, web)
npm.cmd run build

# Run API tests
npm.cmd run test:api

# Run Web tests
npm.cmd run test:web

# Run Python extraction, parser, and PDF generation tests
cd services\pdf-worker
.\.venv\Scripts\python.exe -m pytest -v
```
