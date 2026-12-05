import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env';
import { AppError } from './errors';

export interface StorageProvider {
  saveFile(bucket: 'uploads' | 'processed' | 'generated', filename: string, buffer: Buffer): Promise<{
    storageKey: string;
    storedFilename: string;
    sizeBytes: number;
  }>;
  readFile(storageKey: string): Promise<Buffer>;
  resolveLocalPath(storageKey: string): string;
  deleteFile(storageKey: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}

const ALLOWED_BUCKETS = new Set(['uploads', 'processed', 'generated']);

/**
 * Sanitize filename to prevent path traversal and unsafe filesystem characters.
 */
export function sanitizeFilename(originalName: string): string {
  const base = path.basename(originalName);
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_{2,}/g, '_');
  return cleaned.slice(0, 120) || 'document.pdf';
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir: string) {
    this.rootDir = path.resolve(rootDir);
    for (const bucket of ALLOWED_BUCKETS) {
      fs.mkdirSync(path.join(this.rootDir, bucket), { recursive: true });
    }
  }

  public resolveLocalPath(storageKey: string): string {
    const normalized = storageKey.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = normalized.split('/');
    if (parts.length < 2 || !ALLOWED_BUCKETS.has(parts[0])) {
      throw new AppError(400, 'Invalid storage key');
    }

    const resolved = path.resolve(this.rootDir, ...parts);
    const rootWithSep = this.rootDir.endsWith(path.sep) ? this.rootDir : this.rootDir + path.sep;
    if (!resolved.startsWith(rootWithSep)) {
      throw new AppError(403, 'Access denied: invalid storage path');
    }
    return resolved;
  }

  async saveFile(
    bucket: 'uploads' | 'processed' | 'generated',
    filename: string,
    buffer: Buffer,
  ): Promise<{ storageKey: string; storedFilename: string; sizeBytes: number }> {
    const safeName = sanitizeFilename(filename);
    const uniquePrefix = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}`;
    const storedFilename = `${uniquePrefix}-${safeName}`;
    const storageKey = `${bucket}/${storedFilename}`;
    const targetPath = this.resolveLocalPath(storageKey);

    await fs.promises.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.promises.writeFile(targetPath, buffer);

    return {
      storageKey,
      storedFilename,
      sizeBytes: buffer.length,
    };
  }

  async readFile(storageKey: string): Promise<Buffer> {
    const targetPath = this.resolveLocalPath(storageKey);
    if (!fs.existsSync(targetPath)) {
      throw new AppError(404, 'Stored file not found');
    }
    return fs.promises.readFile(targetPath);
  }

  async deleteFile(storageKey: string): Promise<void> {
    const targetPath = this.resolveLocalPath(storageKey);
    if (fs.existsSync(targetPath)) {
      await fs.promises.unlink(targetPath);
    }
  }

  async exists(storageKey: string): Promise<boolean> {
    try {
      const targetPath = this.resolveLocalPath(storageKey);
      return fs.existsSync(targetPath);
    } catch {
      return false;
    }
  }
}

export function createStorageProvider(): StorageProvider {
  if (env.storageDriver === 'local') {
    return new LocalStorageProvider(env.storageRoot);
  }
  throw new AppError(500, `Unsupported storage driver: ${env.storageDriver}`);
}

export const storageProvider = createStorageProvider();
