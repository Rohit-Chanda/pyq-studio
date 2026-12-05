'use client';

import React from 'react';

const STATUS_MAP: Record<string, { bg: string; label: string }> = {
  UPLOADED: { bg: 'bg-secondary', label: 'Uploaded' },
  QUEUED: { bg: 'bg-info text-dark', label: 'Queued' },
  PROCESSING: { bg: 'bg-primary', label: 'Processing' },
  COMPLETED: { bg: 'bg-success', label: 'Completed' },
  FAILED: { bg: 'bg-danger', label: 'Failed' },
  UNVERIFIED: { bg: 'bg-warning text-dark', label: 'Unverified' },
  VERIFIED: { bg: 'bg-success', label: 'Verified' },
  REJECTED: { bg: 'bg-danger', label: 'Rejected' },
  PRIVATE: { bg: 'bg-secondary', label: 'Private' },
  PENDING_APPROVAL: { bg: 'bg-warning text-dark', label: 'Pending Approval' },
  PENDING: { bg: 'bg-warning text-dark', label: 'Pending' },
  APPROVED: { bg: 'bg-success', label: 'Approved' },
};

export function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_MAP[status] || { bg: 'bg-secondary', label: status };
  return <span className={`badge ${meta.bg} fw-medium`}>{meta.label}</span>;
}
