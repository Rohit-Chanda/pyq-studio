'use client';

import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileSearch,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { StatusBadge } from '../../components/StatusBadge';
import { apiFetch, getApiUrl, getStoredToken } from '../../services/api';
import type { DocumentItem, SubjectItem } from '../../types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DocumentsPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [autoStart, setAutoStart] = useState(true);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedChapterId, setSelectedChapterId] = useState('');
  const [forceOcr, setForceOcr] = useState(false);
  const [languageMode, setLanguageMode] = useState<'en' | 'en+hi'>('en');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [docsRes, subjRes] = await Promise.all([
        apiFetch<{ documents: DocumentItem[] }>('/documents'),
        apiFetch<{ subjects: SubjectItem[] }>('/subjects', { auth: false }),
      ]);
      setDocuments(docsRes.documents);
      setSubjects(subjRes.subjects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Poll automatically while any document is QUEUED or PROCESSING
  useEffect(() => {
    const hasActive = documents.some(
      (d) => d.status === 'QUEUED' || d.status === 'PROCESSING',
    );
    if (!hasActive) return;

    const timer = setInterval(() => {
      loadData();
    }, 3000);
    return () => clearInterval(timer);
  }, [documents, loadData]);

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const invalid = files.find((f) => !f.name.toLowerCase().endsWith('.pdf'));
    if (invalid) {
      setError(`Only PDF files are accepted. "${invalid.name}" is not a PDF.`);
      return;
    }

    const oversized = files.find((f) => f.size > 50 * 1024 * 1024);
    if (oversized) {
      setError(`"${oversized.name}" exceeds the 50 MB upload limit.`);
      return;
    }

    setError(null);
    setNotice(null);
    setUploading(true);
    setUploadProgress(0);

    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file);
    }
    formData.append('autoStart', String(autoStart));
    formData.append('languageMode', languageMode);
    formData.append('forceOcr', String(forceOcr));
    if (selectedSubjectId) formData.append('subjectId', selectedSubjectId);
    if (selectedChapterId) formData.append('chapterId', selectedChapterId);

    try {
      const token = getStoredToken();
      const result = await new Promise<{
        uploadedCount: number;
        results: Array<{ filename: string; status: string; message?: string }>;
      }>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', getApiUrl('/documents/upload'));
        if (token) {
          xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        }
        xhr.upload.onprogress = (evt) => {
          if (evt.lengthComputable) {
            setUploadProgress(Math.round((evt.loaded / evt.total) * 100));
          }
        };
        xhr.onload = () => {
          try {
            const parsed = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300) {
              resolve(parsed);
            } else {
              reject(new Error(parsed?.error || `Upload failed (${xhr.status})`));
            }
          } catch {
            reject(new Error(`Upload failed (${xhr.status})`));
          }
        };
        xhr.onerror = () => reject(new Error('Network error during file upload'));
        xhr.send(formData);
      });

      const messages = result.results.map((r) =>
        r.status === 'uploaded'
          ? `${r.filename}: Uploaded`
          : `${r.filename}: ${r.message || r.status}`,
      );
      setNotice(messages.join(' | '));
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleStartExtraction = async (docId: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/processing/${docId}/start`, {
        method: 'POST',
        body: JSON.stringify({
          subjectId: selectedSubjectId || null,
          chapterId: selectedChapterId || null,
          forceOcr,
          languageMode,
        }),
      });
      setNotice('Extraction job queued. Ensure the Python PDF worker is running.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start extraction');
    }
  };

  const handleDelete = async (doc: DocumentItem) => {
    if (!window.confirm(`Delete "${doc.originalFilename}" and its extracted reference?`)) {
      return;
    }
    setError(null);
    try {
      await apiFetch(`/documents/${doc.id}`, { method: 'DELETE' });
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document');
    }
  };

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId);
  const token = getStoredToken();

  return (
    <AppShell title="PDF Upload Manager">
      {error && (
        <div className="alert alert-danger d-flex align-items-center gap-2 py-2 small">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="alert alert-success d-flex align-items-center gap-2 py-2 small">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      <div className="pyq-card p-4 mb-4">
        <div className="row g-3 align-items-end mb-3">
          <div className="col-md-3">
            <label className="form-label small fw-semibold">Default Subject (Optional)</label>
            <select
              className="form-select form-select-sm"
              value={selectedSubjectId}
              onChange={(e) => {
                setSelectedSubjectId(e.target.value);
                setSelectedChapterId('');
              }}
            >
              <option value="">Auto / Assign Later</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-3">
            <label className="form-label small fw-semibold">Default Chapter (Optional)</label>
            <select
              className="form-select form-select-sm"
              value={selectedChapterId}
              onChange={(e) => setSelectedChapterId(e.target.value)}
              disabled={!activeSubject}
            >
              <option value="">Assign Later</option>
              {(activeSubject?.chapters || []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold">Language Mode</label>
            <select
              className="form-select form-select-sm"
              value={languageMode}
              onChange={(e) => setLanguageMode(e.target.value as 'en' | 'en+hi')}
            >
              <option value="en">English Only</option>
              <option value="en+hi">English + Hindi</option>
            </select>
          </div>
          <div className="col-md-2">
            <div className="form-check">
              <input
                id="autoStartCheck"
                type="checkbox"
                className="form-check-input"
                checked={autoStart}
                onChange={(e) => setAutoStart(e.target.checked)}
              />
              <label htmlFor="autoStartCheck" className="form-check-label small">
                Auto-queue extraction
              </label>
            </div>
          </div>
          <div className="col-md-2">
            <div className="form-check">
              <input
                id="forceOcrCheck"
                type="checkbox"
                className="form-check-input"
                checked={forceOcr}
                onChange={(e) => setForceOcr(e.target.checked)}
              />
              <label htmlFor="forceOcrCheck" className="form-check-label small">
                Force OCR
              </label>
            </div>
          </div>
        </div>

        <div
          className={`pyq-dropzone ${dragOver ? 'drag-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleUploadFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="d-none"
            onChange={(e) => e.target.files && handleUploadFiles(e.target.files)}
          />
          <Upload size={32} className="text-primary mb-2" />
          <div className="fw-semibold">Drag and drop educational PDFs here, or click to browse</div>
          <div className="small text-muted-pyq mt-1">
            Supports multi-file upload, digital &amp; scanned PDFs (English + Hindi), up to 50 MB per file.
          </div>
        </div>

        {uploading && (
          <div className="mt-3">
            <div className="d-flex justify-content-between small mb-1">
              <span>Uploading PDF(s)...</span>
              <span>{uploadProgress}%</span>
            </div>
            <div className="progress" style={{ height: '8px' }}>
              <div
                className="progress-bar progress-bar-striped progress-bar-animated"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="pyq-card p-3">
        <div className="d-flex justify-content-between align-items-center mb-3">
          <h2 className="h6 fw-bold mb-0">Uploaded Documents ({documents.length})</h2>
          <button
            type="button"
            className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
            onClick={loadData}
          >
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <div className="text-center py-4">
            <div className="spinner-border text-primary spinner-border-sm" />
          </div>
        ) : documents.length === 0 ? (
          <div className="text-center text-muted-pyq small py-4">
            No PDFs uploaded yet. Upload a PDF above to begin.
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead>
                <tr className="small text-muted-pyq">
                  <th>File Name</th>
                  <th>Uploaded</th>
                  <th>Size</th>
                  <th>Pages</th>
                  <th>Questions</th>
                  <th>Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const latestJob = doc.processingJobs?.[0];
                  const isBusy = doc.status === 'QUEUED' || doc.status === 'PROCESSING';
                  return (
                    <tr key={doc.id}>
                      <td>
                        <div className="fw-medium text-truncate" style={{ maxWidth: '240px' }}>
                          {doc.originalFilename}
                        </div>
                        {latestJob && (
                          <div className="small text-muted-pyq" style={{ fontSize: '0.75rem' }}>
                            {latestJob.currentStep || latestJob.status} ({latestJob.progressPercent}%)
                          </div>
                        )}
                        {doc.errorMessage && (
                          <div className="small text-danger" style={{ fontSize: '0.75rem' }}>
                            {doc.errorMessage}
                          </div>
                        )}
                      </td>
                      <td className="small text-muted-pyq">
                        {new Date(doc.createdAt).toLocaleDateString()}
                      </td>
                      <td className="small">{formatBytes(doc.fileSizeBytes)}</td>
                      <td className="small">{doc.pageCount || '—'}</td>
                      <td className="small fw-semibold">{doc._count?.questions ?? 0}</td>
                      <td>
                        <StatusBadge status={doc.status} />
                      </td>
                      <td className="text-end">
                        <div className="d-inline-flex gap-1">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                            disabled={isBusy}
                            onClick={() => handleStartExtraction(doc.id)}
                            title="Run PYQ Extraction"
                          >
                            <Play size={13} />
                            <span>{doc.status === 'COMPLETED' ? 'Re-extract' : 'Extract'}</span>
                          </button>

                          <Link
                            href={`/extract?documentId=${doc.id}`}
                            className="btn btn-sm btn-outline-success d-inline-flex align-items-center gap-1"
                            title="Review extracted questions"
                          >
                            <FileSearch size={13} />
                            <span>Review</span>
                          </Link>

                          {token && (
                            <a
                              href={`${getApiUrl(`/documents/${doc.id}/file`)}?token=${encodeURIComponent(token)}`}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center"
                              title="Open original PDF"
                            >
                              <Eye size={13} />
                            </a>
                          )}

                          <button
                            type="button"
                            className="btn btn-sm btn-outline-danger d-inline-flex align-items-center"
                            onClick={() => handleDelete(doc)}
                            title="Delete document"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
