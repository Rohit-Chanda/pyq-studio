'use client';

import { FileText, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useState } from 'react';
import { useAuth } from '../../hooks/useAuth';

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register(name, email, password);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-vh-100 d-flex align-items-center justify-content-center py-5 px-3">
      <div className="pyq-card p-4 p-md-5 w-100" style={{ maxWidth: '440px' }}>
        <div className="text-center mb-4">
          <Link href="/" className="text-decoration-none d-inline-flex align-items-center gap-2 fw-bold fs-4" style={{ color: 'var(--pyq-navy)' }}>
            <FileText size={24} className="text-primary" />
            <span>PYQ Studio</span>
          </Link>
          <p className="text-muted-pyq small mt-2 mb-0">Create your educator or student account</p>
        </div>

        {error && (
          <div className="alert alert-danger py-2 small" role="alert">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="mb-3">
            <label htmlFor="name" className="form-label small fw-semibold">
              Full Name
            </label>
            <input
              id="name"
              type="text"
              className="form-control"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Dr. Ananya Sharma"
              required
              minLength={2}
            />
          </div>

          <div className="mb-3">
            <label htmlFor="email" className="form-label small fw-semibold">
              Email address
            </label>
            <input
              id="email"
              type="email"
              className="form-control"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              required
            />
          </div>

          <div className="mb-4">
            <label htmlFor="password" className="form-label small fw-semibold">
              Password (minimum 8 characters)
            </label>
            <input
              id="password"
              type="password"
              className="form-control"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a strong password"
              required
              minLength={8}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn btn-primary w-100 d-flex align-items-center justify-content-center gap-2"
          >
            <UserPlus size={16} />
            <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
          </button>
        </form>

        <div className="text-center mt-4 small text-muted-pyq">
          Already registered?{' '}
          <Link href="/login" className="fw-semibold text-decoration-none">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
