'use client';

import { ArrowRight, BookOpen, CheckSquare, FileSearch, FileText, Globe, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useAuth } from '../hooks/useAuth';

export default function HomePage() {
  const { user } = useAuth();

  return (
    <div className="min-vh-100 d-flex flex-column" style={{ backgroundColor: 'var(--pyq-bg)' }}>
      <header className="bg-white border-bottom py-3">
        <div className="container d-flex justify-content-between align-items-center">
          <div className="d-flex align-items-center gap-2 fw-bold fs-5" style={{ color: 'var(--pyq-navy)' }}>
            <FileText size={22} className="text-primary" />
            <span>PYQ Studio</span>
          </div>
          <div className="d-flex align-items-center gap-2">
            <Link href="/library" className="btn btn-outline-secondary btn-sm">
              Public Library
            </Link>
            <Link href="/practice" className="btn btn-outline-secondary btn-sm">
              Practice Mode
            </Link>
            {user ? (
              <Link href="/dashboard" className="btn btn-primary btn-sm">
                Go to Dashboard
              </Link>
            ) : (
              <>
                <Link href="/login" className="btn btn-outline-primary btn-sm">
                  Sign In
                </Link>
                <Link href="/register" className="btn btn-primary btn-sm">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-grow-1 py-5">
        <div className="container">
          <div className="row align-items-center g-4 py-4">
            <div className="col-lg-7">
              <span className="badge bg-primary bg-opacity-10 text-primary px-3 py-2 mb-3 fw-semibold">
                Open-Source Bilingual PYQ Platform
              </span>
              <h1 className="display-5 fw-bold mb-3" style={{ color: 'var(--pyq-navy)' }}>
                Extract, Verify, and Publish Previous Year Questions
              </h1>
              <p className="lead text-muted-pyq mb-4">
                Upload educational PDFs (digital or scanned in English and Hindi), automatically detect PYQ
                sections, review questions side-by-side against source pages, and generate clean A4 question
                papers with separate verified answer keys.
              </p>
              <div className="d-flex flex-wrap gap-3">
                <Link
                  href={user ? '/dashboard' : '/register'}
                  className="btn btn-primary btn-lg d-inline-flex align-items-center gap-2"
                >
                  <span>{user ? 'Open Workspace' : 'Create Free Account'}</span>
                  <ArrowRight size={18} />
                </Link>
                <Link href="/library" className="btn btn-outline-secondary btn-lg d-inline-flex align-items-center gap-2">
                  <Globe size={18} />
                  <span>Browse Public Library</span>
                </Link>
              </div>
            </div>

            <div className="col-lg-5">
              <div className="pyq-card p-4">
                <h2 className="h6 fw-bold text-uppercase text-muted-pyq mb-3">Core Workflow</h2>
                <div className="d-flex flex-column gap-3">
                  <div className="d-flex gap-3 align-items-start">
                    <FileSearch size={20} className="text-primary mt-1 flex-shrink-0" />
                    <div>
                      <div className="fw-semibold">Smart PYQ Detection &amp; OCR</div>
                      <div className="small text-muted-pyq">
                        Detects PYQ headings, page continuations, and runs English + Hindi Tesseract OCR.
                      </div>
                    </div>
                  </div>
                  <div className="d-flex gap-3 align-items-start">
                    <BookOpen size={20} className="text-primary mt-1 flex-shrink-0" />
                    <div>
                      <div className="fw-semibold">Structured Question Banks</div>
                      <div className="small text-muted-pyq">
                        Organize by Subject &amp; Chapter, verify answers, and export A4 PDFs with ReportLab.
                      </div>
                    </div>
                  </div>
                  <div className="d-flex gap-3 align-items-start">
                    <CheckSquare size={20} className="text-success mt-1 flex-shrink-0" />
                    <div>
                      <div className="fw-semibold">Practice Mode &amp; Admin Review</div>
                      <div className="small text-muted-pyq">
                        Attempt chapter tests and publish approved banks to the Public Library.
                      </div>
                    </div>
                  </div>
                  <div className="d-flex gap-3 align-items-start">
                    <ShieldCheck size={20} className="text-warning mt-1 flex-shrink-0" />
                    <div>
                      <div className="fw-semibold">Private by Default</div>
                      <div className="small text-muted-pyq">
                        Uploaded PDFs remain isolated per user; public release requires explicit admin approval.
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
