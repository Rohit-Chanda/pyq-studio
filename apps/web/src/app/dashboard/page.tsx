'use client';

import { BookOpen, Cpu, FileCheck, FileText, Upload } from 'lucide-react';
import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { StatusBadge } from '../../components/StatusBadge';
import { apiFetch } from '../../services/api';
import type { DashboardSummaryResponse } from '../../types';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardSummaryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<DashboardSummaryResponse>('/dashboard/summary')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <AppShell title="Dashboard">
      {error && <div className="alert alert-danger">{error}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" role="status" />
        </div>
      ) : data ? (
        <>
          <div className="row g-3 mb-4">
            <div className="col-sm-6 col-xl-3">
              <div className="pyq-stat-card d-flex justify-content-between align-items-center">
                <div>
                  <div className="pyq-stat-label">Total Uploaded PDFs</div>
                  <div className="pyq-stat-value">{data.stats.totalDocuments}</div>
                </div>
                <FileText size={28} className="text-primary opacity-75" />
              </div>
            </div>
            <div className="col-sm-6 col-xl-3">
              <div className="pyq-stat-card d-flex justify-content-between align-items-center">
                <div>
                  <div className="pyq-stat-label">Extracted Questions</div>
                  <div className="pyq-stat-value">{data.stats.totalQuestions}</div>
                </div>
                <FileCheck size={28} className="text-success opacity-75" />
              </div>
            </div>
            <div className="col-sm-6 col-xl-3">
              <div className="pyq-stat-card d-flex justify-content-between align-items-center">
                <div>
                  <div className="pyq-stat-label">Question Banks</div>
                  <div className="pyq-stat-value">{data.stats.totalQuestionBanks}</div>
                </div>
                <BookOpen size={28} className="text-primary opacity-75" />
              </div>
            </div>
            <div className="col-sm-6 col-xl-3">
              <div className="pyq-stat-card d-flex justify-content-between align-items-center">
                <div>
                  <div className="pyq-stat-label">Active Processing Jobs</div>
                  <div className="pyq-stat-value">{data.stats.activeJobsCount}</div>
                </div>
                <Cpu size={28} className="text-warning opacity-75" />
              </div>
            </div>
          </div>

          <div className="row g-4">
            <div className="col-lg-6">
              <div className="pyq-card p-3 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h2 className="h6 fw-bold mb-0">Recently Uploaded Documents</h2>
                  <Link href="/documents" className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1">
                    <Upload size={14} />
                    <span>Upload PDF</span>
                  </Link>
                </div>

                {data.recentDocuments.length === 0 ? (
                  <div className="text-muted-pyq small py-4 text-center">
                    No documents uploaded yet. Upload your first educational PDF to start extracting PYQs.
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-sm align-middle mb-0">
                      <thead>
                        <tr className="small text-muted-pyq">
                          <th>File Name</th>
                          <th>Pages</th>
                          <th>Size</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.recentDocuments.map((doc) => (
                          <tr key={doc.id}>
                            <td className="text-truncate" style={{ maxWidth: '210px' }}>
                              {doc.originalFilename}
                            </td>
                            <td className="small">{doc.pageCount || '—'}</td>
                            <td className="small">{formatBytes(doc.fileSizeBytes)}</td>
                            <td>
                              <StatusBadge status={doc.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="col-lg-6">
              <div className="pyq-card p-3 h-100">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <h2 className="h6 fw-bold mb-0">Processing Jobs &amp; Generated PDFs</h2>
                  <Link href="/question-banks" className="btn btn-sm btn-outline-secondary">
                    Question Banks
                  </Link>
                </div>

                {data.recentJobs.length === 0 && data.recentGeneratedPdfs.length === 0 ? (
                  <div className="text-muted-pyq small py-4 text-center">
                    No processing jobs or exported PDFs yet.
                  </div>
                ) : (
                  <div className="d-flex flex-column gap-3">
                    {data.recentJobs.length > 0 && (
                      <div>
                        <div className="small fw-semibold text-muted-pyq mb-2">Recent Extraction Jobs</div>
                        <ul className="list-group list-group-flush">
                          {data.recentJobs.map((job) => (
                            <li
                              key={job.id}
                              className="list-group-item px-0 d-flex justify-content-between align-items-center"
                            >
                              <div className="small text-truncate me-2">
                                <div className="fw-medium">
                                  {job.document?.originalFilename || job.jobType}
                                </div>
                                <div className="text-muted-pyq" style={{ fontSize: '0.75rem' }}>
                                  {job.currentStep || 'Queued'} ({job.progressPercent}%)
                                </div>
                              </div>
                              <StatusBadge status={job.status} />
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {data.recentGeneratedPdfs.length > 0 && (
                      <div>
                        <div className="small fw-semibold text-muted-pyq mb-2">Recently Generated PDFs</div>
                        <ul className="list-group list-group-flush">
                          {data.recentGeneratedPdfs.map((pdf) => (
                            <li
                              key={pdf.id}
                              className="list-group-item px-0 d-flex justify-content-between align-items-center"
                            >
                              <div className="small">
                                <div className="fw-medium">{pdf.title}</div>
                                <div className="text-muted-pyq" style={{ fontSize: '0.75rem' }}>
                                  {pdf.exportType === 'ANSWER_KEY' ? 'Answer Key' : 'Question Paper'} ·{' '}
                                  {formatBytes(pdf.fileSizeBytes)}
                                </div>
                              </div>
                              <span className="badge bg-light text-dark border">{pdf.exportType}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      ) : null}
    </AppShell>
  );
}
