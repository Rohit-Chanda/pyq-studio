'use client';

import { BookOpen, CheckSquare, Download, Eye, Search } from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { apiFetch, getApiUrl } from '../../services/api';
import type { QuestionBankSummary, QuestionWithRelations, SubjectItem } from '../../types';

interface PublicBankDetail extends QuestionBankSummary {
  items: Array<{
    id: string;
    question: QuestionWithRelations;
  }>;
}

export default function PublicLibraryPage() {
  const [banks, setBanks] = useState<QuestionBankSummary[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [subjectId, setSubjectId] = useState('');
  const [search, setSearch] = useState('');
  const [activeBank, setActiveBank] = useState<PublicBankDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (subjectId) params.set('subjectId', subjectId);
      if (search.trim()) params.set('search', search.trim());

      const [banksRes, subjRes] = await Promise.all([
        apiFetch<{ questionBanks: QuestionBankSummary[] }>(
          `/public/question-banks?${params.toString()}`,
          { auth: false },
        ),
        apiFetch<{ subjects: SubjectItem[] }>('/subjects', { auth: false }),
      ]);
      setBanks(banksRes.questionBanks);
      setSubjects(subjRes.subjects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load public library');
    } finally {
      setLoading(false);
    }
  }, [subjectId, search]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const openBankPreview = async (id: string) => {
    try {
      const res = await apiFetch<{ questionBank: PublicBankDetail }>(
        `/public/question-banks/${id}`,
        { auth: false },
      );
      setActiveBank(res.questionBank);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open public bank');
    }
  };

  return (
    <AppShell title="Public Library" requireAuth={false}>
      <div className="pyq-card p-3 mb-4">
        <div className="row g-2 align-items-center">
          <div className="col-md-4">
            <select
              className="form-select form-select-sm"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              <option value="">All Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-5">
            <div className="input-group input-group-sm">
              <span className="input-group-text bg-white">
                <Search size={14} />
              </span>
              <input
                type="text"
                className="form-control"
                placeholder="Search approved question banks..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>
          <div className="col-md-3 text-md-end small text-muted-pyq">
            Showing admin-approved public banks only
          </div>
        </div>
      </div>

      {error && <div className="alert alert-danger py-2 small">{error}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" />
        </div>
      ) : banks.length === 0 ? (
        <div className="pyq-card p-5 text-center text-muted-pyq">
          No approved public question banks are available yet. Registered users can submit question banks for admin approval.
        </div>
      ) : (
        <div className="row g-4">
          <div className={activeBank ? 'col-lg-5' : 'col-12'}>
            <div className="row g-3">
              {banks.map((bank) => (
                <div key={bank.id} className={activeBank ? 'col-12' : 'col-md-6 col-xl-4'}>
                  <div className="pyq-card p-3 h-100 d-flex flex-column justify-content-between">
                    <div>
                      <div className="d-flex align-items-center gap-2 mb-1">
                        <BookOpen size={16} className="text-primary" />
                        <span className="fw-bold">{bank.title}</span>
                      </div>
                      <div className="small text-muted-pyq mb-2">
                        {bank.subject?.name || 'General'}
                        {bank.chapter ? ` → ${bank.chapter.name}` : ''} ·{' '}
                        {bank._count?.items ?? 0} questions · By {bank.user?.name || 'Educator'}
                      </div>
                      {bank.description && (
                        <div className="small text-secondary mb-3">{bank.description}</div>
                      )}
                    </div>

                    <div className="d-flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                        onClick={() => openBankPreview(bank.id)}
                      >
                        <Eye size={13} />
                        <span>View Questions</span>
                      </button>
                      <Link
                        href={`/practice?questionBankId=${bank.id}`}
                        className="btn btn-sm btn-success d-inline-flex align-items-center gap-1"
                      >
                        <CheckSquare size={13} />
                        <span>Practice</span>
                      </Link>
                      {(bank.exportedPdfs || []).map((pdf) => (
                        <a
                          key={pdf.id}
                          href={getApiUrl(`/export/${pdf.id}/download`)}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                        >
                          <Download size={13} />
                          <span>{pdf.exportType === 'ANSWER_KEY' ? 'Key PDF' : 'Paper PDF'}</span>
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {activeBank && (
            <div className="col-lg-7">
              <div className="pyq-card p-3">
                <div className="d-flex justify-content-between align-items-center mb-3 border-bottom pb-2">
                  <div>
                    <h2 className="h6 fw-bold mb-0">{activeBank.title}</h2>
                    <div className="small text-muted-pyq">
                      {activeBank.items.length} question(s)
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary"
                    onClick={() => setActiveBank(null)}
                  >
                    Close Preview
                  </button>
                </div>

                <div className="d-flex flex-column gap-3" style={{ maxHeight: '620px', overflowY: 'auto' }}>
                  {activeBank.items.map((item, idx) => (
                    <div key={item.id} className="border rounded p-3">
                      <div className="small fw-bold text-primary mb-1">
                        Q{idx + 1}. {item.question.examName ? `[${item.question.examName}]` : ''}
                      </div>
                      {item.question.textEn && <div className="mb-1">{item.question.textEn}</div>}
                      {item.question.textHi && (
                        <div className="mb-2 devanagari-text">{item.question.textHi}</div>
                      )}
                      <div className="row g-1 small">
                        {item.question.options.map((opt) => (
                          <div key={opt.id || opt.label} className="col-md-6">
                            <strong>({opt.label})</strong> {opt.textEn || ''}{' '}
                            <span className="devanagari-text">{opt.textHi || ''}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
