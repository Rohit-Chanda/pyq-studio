'use client';

import {
  BookOpen,
  CheckSquare,
  FileSearch,
  FileText,
  FolderOpen,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';

interface AppShellProps {
  title: string;
  children: React.ReactNode;
  requireAuth?: boolean;
}

export function AppShell({ title, children, requireAuth = true }: AppShellProps) {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  React.useEffect(() => {
    if (!loading && requireAuth && !user) {
      router.push('/login');
    }
  }, [loading, requireAuth, user, router]);

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center vh-100">
        <div className="spinner-border text-primary" role="status">
          <span className="visually-hidden">Loading...</span>
        </div>
      </div>
    );
  }

  if (requireAuth && !user) {
    return null;
  }

  const navItems = [
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, authOnly: true },
    { href: '/documents', label: 'PDF Manager', icon: Upload, authOnly: true },
    { href: '/extract', label: 'Extract Questions', icon: FileSearch, authOnly: true },
    { href: '/question-banks', label: 'Question Banks', icon: BookOpen, authOnly: true },
    { href: '/practice', label: 'Practice Tests', icon: CheckSquare, authOnly: false },
    { href: '/my-documents', label: 'My Documents', icon: FolderOpen, authOnly: true },
    { href: '/library', label: 'Public Library', icon: Globe, authOnly: false },
    { href: '/settings', label: 'Settings', icon: Settings, authOnly: true },
  ];

  const visibleNav = navItems.filter((item) => !item.authOnly || Boolean(user));

  return (
    <div className="pyq-shell">
      <aside className={`pyq-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="pyq-brand d-flex justify-content-between align-items-center">
          <div>
            <div className="pyq-brand-title d-flex align-items-center gap-2">
              <FileText size={20} />
              <span>PYQ Studio</span>
            </div>
            <div className="pyq-brand-subtitle mt-1">Question Bank Platform</div>
          </div>
        </div>

        <nav className="py-3 flex-grow-1 overflow-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`pyq-nav-link ${isActive ? 'active' : ''}`}
                onClick={() => setSidebarOpen(false)}
              >
                <Icon size={17} />
                <span>{item.label}</span>
              </Link>
            );
          })}

          {user?.role === 'ADMIN' && (
            <>
              <div className="px-4 pt-3 pb-1 text-uppercase small text-secondary fw-semibold">
                Administration
              </div>
              <Link
                href="/admin"
                className={`pyq-nav-link ${pathname.startsWith('/admin') ? 'active' : ''}`}
                onClick={() => setSidebarOpen(false)}
              >
                <ShieldCheck size={17} />
                <span>Admin Panel</span>
              </Link>
            </>
          )}
        </nav>

        <div className="p-3 border-top border-secondary border-opacity-25">
          {user ? (
            <div className="d-flex align-items-center justify-content-between gap-2">
              <div className="text-truncate">
                <div className="small fw-semibold text-white text-truncate">{user.name}</div>
                <div className="small text-info" style={{ fontSize: '0.72rem' }}>
                  {user.role === 'ADMIN' ? 'Administrator' : 'Registered User'}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-outline-light"
                onClick={() => {
                  logout();
                  router.push('/login');
                }}
                title="Sign out"
              >
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <div className="d-grid gap-2">
              <Link href="/login" className="btn btn-sm btn-primary">
                Sign In
              </Link>
              <Link href="/register" className="btn btn-sm btn-outline-light">
                Create Account
              </Link>
            </div>
          )}
        </div>
      </aside>

      <div className="pyq-main">
        <header className="pyq-topbar">
          <div className="d-flex align-items-center gap-3">
            <button
              type="button"
              className="btn btn-outline-secondary btn-sm d-lg-none"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label="Toggle navigation"
            >
              <Menu size={18} />
            </button>
            <h1 className="h5 mb-0 fw-bold">{title}</h1>
          </div>

          <div className="d-flex align-items-center gap-2">
            {user ? (
              <Link href="/documents" className="btn btn-primary btn-sm d-flex align-items-center gap-1">
                <Upload size={15} />
                <span>Quick Upload</span>
              </Link>
            ) : (
              <Link href="/login" className="btn btn-primary btn-sm">
                Sign In
              </Link>
            )}
          </div>
        </header>

        <main className="pyq-content">{children}</main>
      </div>
    </div>
  );
}
