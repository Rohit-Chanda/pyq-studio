import 'bootstrap/dist/css/bootstrap.min.css';
import type { Metadata } from 'next';
import React from 'react';
import { AuthProvider } from '../hooks/useAuth';
import '../styles/globals.css';

export const metadata: Metadata = {
  title: 'PYQ Studio | Previous Year Question Extractor & Question Bank',
  description:
    'Extract, review, organize, and practice Previous Year Questions from educational PDFs.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
