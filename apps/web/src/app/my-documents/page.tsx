'use client';

import { FileText, Upload } from 'lucide-react';
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { StatusBadge } from '../../components/StatusBadge';
import { apiFetch, getApiUrl, getStoredToken } from '../../services/api';
import type { DocumentItem } from '../../types';

export default function MyDocumentsPage() {
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const token = getStoredToken();

  useEffect(() => {
    apiFetch<{ documents: DocumentItem[] }>('/documents')
      .then((res) => setDocuments(res.documents))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load documents'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <AppShell title="My Documents">
      <div className="d-flex justify-content-between align-items-center mb-3">
        <p className="text-muted-pyq small mb-0">
          All uploaded PDFs are private to your account and never published automatically.
        </p>
        <Link href="/documents" className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1">
          <Upload size={14} />
          <span>Upload New PDF</span>
        </Link>
      </div>

      {error && <div className="alert alert-danger small">{error}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" />
        </div>
      ) : documents.length === 0 ? (
        <div className="pyq-card p-5 text-center text-muted-pyq">
          You have not uploaded any PDFs yet.
        </div>
      ) : (
        <div className="row g-3">
          {documents.map((doc) => (
            <div key={doc.id} className="col-md-6 col-xl-4">
              <div className="pyq-card p-3 h-100 d-flex flex-column justify-content-between">
                <div>
                  <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                    <div className="d-flex align-items-center gap-2 min-w-0">
                      <FileText size={18} className="text-primary flex-shrink-0" />
                      <span className="fw-semibold text-truncate">{doc.originalFilename}</span>
                    </div>
                    <StatusBadge status={doc.status} />
                  </div>
                  <div className="small text-muted-pyq mb-3">
                    Pages: {doc.pageCount || '—'} · Extracted Questions: {doc._count?.questions ?? 0}
                  </div>
                </div>
                <div className="d-flex gap-2">
                  <Link href={`/extract?documentId=${doc.id}`} className="btn btn-sm btn-primary flex-grow-1">
                    Review Questions
                  </Link>
                  {token && (
                    <a
                      href={`${getApiUrl(`/documents/${doc.id}/file`)}?token=${encodeURIComponent(token)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm btn-outline-secondary"
                    >
                      Open PDF
                    </a>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
