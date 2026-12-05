'use client';

import { BookOpen, FolderTree, Plus, Search, Trash2 } from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { StatusBadge } from '../../components/StatusBadge';
import { apiFetch } from '../../services/api';
import type { QuestionBankSummary, SubjectItem } from '../../types';

export default function QuestionBanksPage() {
  const [banks, setBanks] = useState<QuestionBankSummary[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [search, setSearch] = useState('');

  // Create form
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [chapterId, setChapterId] = useState('');
  const [creating, setCreating] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterSubjectId) params.set('subjectId', filterSubjectId);
      if (search.trim()) params.set('search', search.trim());

      const [banksRes, subjRes] = await Promise.all([
        apiFetch<{ questionBanks: QuestionBankSummary[] }>(
          `/question-banks?${params.toString()}`,
        ),
        apiFetch<{ subjects: SubjectItem[] }>('/subjects', { auth: false }),
      ]);
      setBanks(banksRes.questionBanks);
      setSubjects(subjRes.subjects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load question banks');
    } finally {
      setLoading(false);
    }
  }, [filterSubjectId, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setCreating(true);
    try {
      await apiFetch('/question-banks', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description: description || null,
          subjectId: subjectId || null,
          chapterId: chapterId || null,
        }),
      });
      setTitle('');
      setDescription('');
      setSubjectId('');
      setChapterId('');
      setNotice('Private question bank created.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create question bank');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (bank: QuestionBankSummary) => {
    if (!window.confirm(`Delete question bank "${bank.title}"?`)) return;
    try {
      await apiFetch(`/question-banks/${bank.id}`, { method: 'DELETE' });
      setBanks((prev) => prev.filter((b) => b.id !== bank.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete bank');
    }
  };

  const selectedSubject = subjects.find((s) => s.id === subjectId);

  return (
    <AppShell title="Question Banks">
      {error && <div className="alert alert-danger py-2 small">{error}</div>}
      {notice && <div className="alert alert-success py-2 small">{notice}</div>}

      <div className="row g-4">
        <div className="col-lg-4">
          <div className="pyq-card p-3 mb-4">
            <h2 className="h6 fw-bold mb-3 d-flex align-items-center gap-2">
              <Plus size={16} className="text-primary" />
              <span>Create Private Question Bank</span>
            </h2>
            <form onSubmit={handleCreate}>
              <div className="mb-2">
                <label className="form-label small fw-semibold">Title</label>
                <input
                  type="text"
                  className="form-control form-control-sm"
                  placeholder="e.g. Biology - Human Reproduction PYQs"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  minLength={3}
                />
              </div>
              <div className="mb-2">
                <label className="form-label small fw-semibold">Subject</label>
                <select
                  className="form-select form-select-sm"
                  value={subjectId}
                  onChange={(e) => {
                    setSubjectId(e.target.value);
                    setChapterId('');
                  }}
                >
                  <option value="">General / Mixed</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mb-2">
                <label className="form-label small fw-semibold">Chapter</label>
                <select
                  className="form-select form-select-sm"
                  value={chapterId}
                  onChange={(e) => setChapterId(e.target.value)}
                  disabled={!selectedSubject}
                >
                  <option value="">All Chapters</option>
                  {(selectedSubject?.chapters || []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Description</label>
                <textarea
                  rows={2}
                  className="form-control form-control-sm"
                  placeholder="Optional notes about included exams or chapters"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <button
                type="submit"
                disabled={creating}
                className="btn btn-primary btn-sm w-100"
              >
                {creating ? 'Creating...' : 'Create Question Bank'}
              </button>
            </form>
          </div>

          <div className="pyq-card p-3">
            <h2 className="h6 fw-bold mb-2 d-flex align-items-center gap-2">
              <FolderTree size={16} className="text-primary" />
              <span>Subjects &amp; Chapters</span>
            </h2>
            <div className="small">
              {subjects.map((subj) => (
                <div key={subj.id} className="mb-2">
                  <button
                    type="button"
                    className={`btn btn-link btn-sm p-0 text-decoration-none fw-semibold ${
                      filterSubjectId === subj.id ? 'text-primary' : 'text-dark'
                    }`}
                    onClick={() =>
                      setFilterSubjectId(filterSubjectId === subj.id ? '' : subj.id)
                    }
                  >
                    {subj.name}
                  </button>
                  <ul className="list-unstyled ps-3 mb-1 text-muted-pyq">
                    {subj.chapters.map((ch) => (
                      <li key={ch.id}>• {ch.name}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="col-lg-8">
          <div className="pyq-card p-3">
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
              <h2 className="h6 fw-bold mb-0">My Question Banks ({banks.length})</h2>
              <div className="input-group input-group-sm" style={{ maxWidth: '260px' }}>
                <span className="input-group-text bg-white">
                  <Search size={14} />
                </span>
                <input
                  type="text"
                  className="form-control"
                  placeholder="Search banks..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            {loading ? (
              <div className="text-center py-4">
                <div className="spinner-border text-primary spinner-border-sm" />
              </div>
            ) : banks.length === 0 ? (
              <div className="text-center text-muted-pyq small py-5">
                No question banks found. Create one on the left, then add extracted questions and generate PDFs.
              </div>
            ) : (
              <div className="d-flex flex-column gap-3">
                {banks.map((bank) => (
                  <div key={bank.id} className="border rounded p-3 bg-white">
                    <div className="d-flex justify-content-between align-items-start gap-2">
                      <div>
                        <div className="d-flex align-items-center gap-2">
                          <BookOpen size={16} className="text-primary" />
                          <Link
                            href={`/question-banks/${bank.id}`}
                            className="fw-bold text-decoration-none text-dark"
                          >
                            {bank.title}
                          </Link>
                          <StatusBadge status={bank.status} />
                        </div>
                        <div className="small text-muted-pyq mt-1">
                          {bank.subject?.name || 'General'}
                          {bank.chapter ? ` → ${bank.chapter.name}` : ''} ·{' '}
                          <strong>{bank._count?.items ?? 0}</strong> question(s)
                        </div>
                        {bank.description && (
                          <div className="small text-secondary mt-1">{bank.description}</div>
                        )}
                      </div>

                      <div className="d-flex gap-1">
                        <Link
                          href={`/question-banks/${bank.id}`}
                          className="btn btn-sm btn-primary"
                        >
                          Open &amp; Export
                        </Link>
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => handleDelete(bank)}
                          title="Delete bank"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
