'use client';

import { Save } from 'lucide-react';
import React, { useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../services/api';

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (user?.name) setName(user.name);
  }, [user?.name]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      await apiFetch('/auth/me', {
        method: 'PUT',
        body: JSON.stringify({ name }),
      });
      await refreshUser();
      setMessage('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell title="Settings">
      <div className="row">
        <div className="col-lg-6">
          <div className="pyq-card p-4">
            <h2 className="h6 fw-bold mb-3">Account Profile</h2>

            {message && <div className="alert alert-success py-2 small">{message}</div>}
            {error && <div className="alert alert-danger py-2 small">{error}</div>}

            <form onSubmit={handleSave}>
              <div className="mb-3">
                <label className="form-label small fw-semibold">Full Name</label>
                <input
                  type="text"
                  className="form-control"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  minLength={2}
                />
              </div>

              <div className="mb-3">
                <label className="form-label small fw-semibold">Email</label>
                <input type="email" className="form-control" value={user?.email || ''} disabled />
              </div>

              <div className="mb-4">
                <label className="form-label small fw-semibold">Role</label>
                <input type="text" className="form-control" value={user?.role || ''} disabled />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="btn btn-primary d-inline-flex align-items-center gap-2"
              >
                <Save size={15} />
                <span>{saving ? 'Saving...' : 'Save Changes'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
