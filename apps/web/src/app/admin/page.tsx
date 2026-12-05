'use client';

import { Check, Plus, ShieldCheck, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../services/api';
import type { DocumentItem, ProcessingJobItem, SubjectItem } from '../../types';

interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'REGISTERED_USER';
  isActive: boolean;
  createdAt: string;
  counts: { documents: number; questionBanks: number; questions: number };
}

interface PublicationRequestRow {
  id: string;
  status: string;
  submissionNotes: string | null;
  reviewNotes: string | null;
  submittedAt: string;
  submittedBy: { name: string; email: string };
  questionBank: {
    id: string;
    title: string;
    subject?: { name: string } | null;
    chapter?: { name: string } | null;
    _count: { items: number };
  };
}

export default function AdminPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<'publications' | 'users' | 'taxonomy' | 'jobs'>('publications');
  const [requests, setRequests] = useState<PublicationRequestRow[]>([]);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [jobs, setJobs] = useState<ProcessingJobItem[]>([]);

  const [newSubjectName, setNewSubjectName] = useState('');
  const [newSubjectDesc, setNewSubjectDesc] = useState('');
  const [chapterSubjectId, setChapterSubjectId] = useState('');
  const [newChapterName, setNewChapterName] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    if (user?.role !== 'ADMIN') return;
    setLoading(true);
    try {
      const [pubRes, usersRes, subjRes, docsRes, jobsRes] = await Promise.all([
        apiFetch<{ requests: PublicationRequestRow[] }>('/admin/publication-requests'),
        apiFetch<{ users: AdminUserRow[] }>('/admin/users'),
        apiFetch<{ subjects: SubjectItem[] }>('/subjects', { auth: false }),
        apiFetch<{ documents: DocumentItem[] }>('/documents?scope=all'),
        apiFetch<{ jobs: ProcessingJobItem[] }>('/processing/jobs?scope=all'),
      ]);
      setRequests(pubRes.requests);
      setUsers(usersRes.users);
      setSubjects(subjRes.subjects);
      setDocuments(docsRes.documents);
      setJobs(jobsRes.jobs);
      if (subjRes.subjects.length > 0 && !chapterSubjectId) {
        setChapterSubjectId(subjRes.subjects[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin data');
    } finally {
      setLoading(false);
    }
  }, [user?.role, chapterSubjectId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (user && user.role !== 'ADMIN') {
    return (
      <AppShell title="Admin Panel">
        <div className="alert alert-danger">Administrator privileges required to access this page.</div>
      </AppShell>
    );
  }

  const handlePublicationAction = async (id: string, action: 'approve' | 'reject') => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/admin/publication-requests/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setNotice(`Publication request ${action}d.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    }
  };

  const toggleUserActive = async (target: AdminUserRow) => {
    setError(null);
    try {
      await apiFetch(`/admin/users/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !target.isActive }),
      });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user');
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/subjects', {
        method: 'POST',
        body: JSON.stringify({ name: newSubjectName, description: newSubjectDesc || undefined }),
      });
      setNewSubjectName('');
      setNewSubjectDesc('');
      setNotice('Subject created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create subject');
    }
  };

  const handleCreateChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/subjects/chapters', {
        method: 'POST',
        body: JSON.stringify({ subjectId: chapterSubjectId, name: newChapterName }),
      });
      setNewChapterName('');
      setNotice('Chapter created.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create chapter');
    }
  };

  return (
    <AppShell title="Admin Panel">
      <div className="d-flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          className={`btn btn-sm ${tab === 'publications' ? 'btn-primary' : 'btn-outline-secondary'}`}
          onClick={() => setTab('publications')}
        >
          Publication Requests ({requests.filter((r) => r.status === 'PENDING').length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'users' ? 'btn-primary' : 'btn-outline-secondary'}`}
          onClick={() => setTab('users')}
        >
          Users ({users.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'taxonomy' ? 'btn-primary' : 'btn-outline-secondary'}`}
          onClick={() => setTab('taxonomy')}
        >
          Subjects &amp; Chapters ({subjects.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'jobs' ? 'btn-primary' : 'btn-outline-secondary'}`}
          onClick={() => setTab('jobs')}
        >
          Documents &amp; Jobs ({jobs.length})
        </button>
      </div>

      {error && <div className="alert alert-danger py-2 small">{error}</div>}
      {notice && <div className="alert alert-success py-2 small">{notice}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" />
        </div>
      ) : (
        <>
          {tab === 'publications' && (
            <div className="pyq-card p-3">
              <h2 className="h6 fw-bold mb-3 d-flex align-items-center gap-2">
                <ShieldCheck size={17} className="text-primary" />
                <span>Public Library Approval Queue</span>
              </h2>
              {requests.length === 0 ? (
                <div className="text-muted-pyq small py-4 text-center">No publication requests yet.</div>
              ) : (
                <div className="table-responsive">
                  <table className="table align-middle mb-0 small">
                    <thead>
                      <tr>
                        <th>Question Bank</th>
                        <th>Submitted By</th>
                        <th>Questions</th>
                        <th>Status</th>
                        <th className="text-end">Review</th>
                      </tr>
                    </thead>
                    <tbody>
                      {requests.map((req) => (
                        <tr key={req.id}>
                          <td>
                            <div className="fw-semibold">{req.questionBank.title}</div>
                            <div className="text-muted-pyq">
                              {req.questionBank.subject?.name || 'General'}
                              {req.questionBank.chapter ? ` → ${req.questionBank.chapter.name}` : ''}
                            </div>
                          </td>
                          <td>{req.submittedBy.name}</td>
                          <td>{req.questionBank._count.items}</td>
                          <td>
                            <StatusBadge status={req.status} />
                          </td>
                          <td className="text-end">
                            <div className="d-inline-flex gap-1">
                              <button
                                type="button"
                                className="btn btn-sm btn-success d-inline-flex align-items-center gap-1"
                                disabled={req.status === 'APPROVED'}
                                onClick={() => handlePublicationAction(req.id, 'approve')}
                              >
                                <Check size={13} /> Approve
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                                disabled={req.status === 'REJECTED'}
                                onClick={() => handlePublicationAction(req.id, 'reject')}
                              >
                                <X size={13} /> Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === 'users' && (
            <div className="pyq-card p-3">
              <h2 className="h6 fw-bold mb-3">Registered Users</h2>
              <div className="table-responsive">
                <table className="table align-middle mb-0 small">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Email</th>
                      <th>Role</th>
                      <th>Docs / Questions / Banks</th>
                      <th>Status</th>
                      <th className="text-end">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u.id}>
                        <td className="fw-semibold">{u.name}</td>
                        <td>{u.email}</td>
                        <td>{u.role}</td>
                        <td>
                          {u.counts.documents} / {u.counts.questions} / {u.counts.questionBanks}
                        </td>
                        <td>
                          <span className={`badge ${u.isActive ? 'bg-success' : 'bg-danger'}`}>
                            {u.isActive ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="text-end">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-secondary"
                            disabled={u.id === user?.id}
                            onClick={() => toggleUserActive(u)}
                          >
                            {u.isActive ? 'Disable' : 'Enable'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'taxonomy' && (
            <div className="row g-4">
              <div className="col-md-5">
                <div className="pyq-card p-3 mb-3">
                  <h2 className="h6 fw-bold mb-3">Add Subject</h2>
                  <form onSubmit={handleCreateSubject}>
                    <input
                      type="text"
                      className="form-control form-control-sm mb-2"
                      placeholder="Subject Name (e.g. Mathematics)"
                      value={newSubjectName}
                      onChange={(e) => setNewSubjectName(e.target.value)}
                      required
                    />
                    <input
                      type="text"
                      className="form-control form-control-sm mb-2"
                      placeholder="Description"
                      value={newSubjectDesc}
                      onChange={(e) => setNewSubjectDesc(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1">
                      <Plus size={14} /> Add Subject
                    </button>
                  </form>
                </div>

                <div className="pyq-card p-3">
                  <h2 className="h6 fw-bold mb-3">Add Chapter</h2>
                  <form onSubmit={handleCreateChapter}>
                    <select
                      className="form-select form-select-sm mb-2"
                      value={chapterSubjectId}
                      onChange={(e) => setChapterSubjectId(e.target.value)}
                      required
                    >
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      className="form-control form-control-sm mb-2"
                      placeholder="Chapter Name"
                      value={newChapterName}
                      onChange={(e) => setNewChapterName(e.target.value)}
                      required
                    />
                    <button type="submit" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1">
                      <Plus size={14} /> Add Chapter
                    </button>
                  </form>
                </div>
              </div>

              <div className="col-md-7">
                <div className="pyq-card p-3">
                  <h2 className="h6 fw-bold mb-3">Subject &amp; Chapter Hierarchy</h2>
                  {subjects.map((s) => (
                    <div key={s.id} className="mb-3 border-bottom pb-2">
                      <div className="fw-bold">{s.name}</div>
                      <div className="small text-muted-pyq mb-1">{s.description}</div>
                      <div className="d-flex flex-wrap gap-1">
                        {s.chapters.map((c) => (
                          <span key={c.id} className="badge bg-light text-dark border">
                            {c.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'jobs' && (
            <div className="pyq-card p-3">
              <h2 className="h6 fw-bold mb-3">
                All Uploaded Documents ({documents.length}) &amp; Processing Jobs ({jobs.length})
              </h2>
              <div className="table-responsive">
                <table className="table align-middle mb-0 small">
                  <thead>
                    <tr>
                      <th>Document</th>
                      <th>Job Type</th>
                      <th>Progress</th>
                      <th>Status</th>
                      <th>Error</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((job) => (
                      <tr key={job.id}>
                        <td>{job.document?.originalFilename || job.id}</td>
                        <td>{job.jobType}</td>
                        <td>
                          {job.progressPercent}% — {job.currentStep || '—'}
                        </td>
                        <td>
                          <StatusBadge status={job.status} />
                        </td>
                        <td className="text-danger">{job.errorLog ? job.errorLog.slice(0, 120) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </AppShell>
  );
}
