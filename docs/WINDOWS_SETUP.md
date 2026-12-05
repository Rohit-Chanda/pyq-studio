# PYQ Studio — Windows 10/11 Local Setup Guide

## 1. Prerequisites

1. **Node.js 20+** (LTS recommended)
2. **Python 3.11+** (with `pip` and `venv`)
3. **PostgreSQL 15+** (native Windows installer or Docker Desktop)
4. **Tesseract OCR for Windows** with English (`eng`) and Hindi (`hin`) language packs

---

## 2. Installing PostgreSQL on Windows

### Option A: Native PostgreSQL Installer
1. Download the official PostgreSQL installer from https://www.postgresql.org/download/windows/ or install via winget:
   ```powershell
   winget install PostgreSQL.PostgreSQL.16
   ```
2. Create the database `pyq_studio`:
   ```powershell
   psql -U postgres -c "CREATE DATABASE pyq_studio;"
   ```
3. Update `DATABASE_URL` in `.env` with your PostgreSQL username/password.

### Option B: Docker Desktop (Optional)
```powershell
docker compose up -d postgres
```

---

## 3. Installing Tesseract OCR & Hindi Language Pack on Windows

1. Install Tesseract OCR (UB Mannheim build recommended):
   ```powershell
   winget install UB-Mannheim.TesseractOCR
   ```
   Default installation path: `C:\Program Files\Tesseract-OCR\tesseract.exe`.
2. During installation, check **Additional script data -> Devanagari** and **Additional language data -> Hindi (`hin`)**.
3. If you already installed Tesseract without Hindi:
   - Download `hin.traineddata` from the official `tessdata_best` or `tessdata` GitHub repository (`https://github.com/tesseract-ocr/tessdata_best/raw/main/hin.traineddata`).
   - Copy `hin.traineddata` into `C:\Program Files\Tesseract-OCR\tessdata\`.
4. Verify installation in PowerShell:
   ```powershell
   & "C:\Program Files\Tesseract-OCR\tesseract.exe" --list-langs
   ```
   Ensure both `eng` and `hin` appear in the output.

---

## 4. Devanagari Unicode Fonts on Windows (For Multilingual PDF Export)

ReportLab requires a TrueType font that supports both Latin and Devanagari Unicode glyphs (or a dedicated Devanagari font paired with a Latin font):

- **Built-in on Windows 10/11**: `C:\Windows\Fonts\Nirmala.ttc` (or `Nirmala.ttf`) (`Nirmala UI`) supports Devanagari and Latin characters natively.
- **Recommended free Google Font**: **Noto Sans Devanagari** (`https://fonts.google.com/noto/specimen/Noto+Sans+Devanagari`) and **Noto Sans**.
  1. Download and unzip `NotoSansDevanagari-Regular.ttf` and `NotoSansDevanagari-Bold.ttf`.
  2. Right-click -> **Install for all users** (or place in `services/pdf-worker/fonts/`).
  3. Set `DEVANAGARI_FONT_PATH` in `.env` if using a custom path.

---

## 5. Running PYQ Studio Locally (3 Terminal Windows)

Copy `.env.example` to `.env` first:
```powershell
Copy-Item .env.example .env
```

### Terminal 1 — Express Backend API
```powershell
npm.cmd install
npm.cmd run prisma:generate
npm.cmd run prisma:migrate
npm.cmd run prisma:seed
npm.cmd run dev:api
```

### Terminal 2 — Next.js Frontend
```powershell
npm.cmd run dev:web
```

### Terminal 3 — Python PDF Processing Worker
```powershell
cd services\pdf-worker
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python main.py
```
