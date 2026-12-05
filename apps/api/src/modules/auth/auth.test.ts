import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../../app';
import { loginSchema, registerSchema } from './auth.schemas';
import { computeSha256, LocalStorageProvider, sanitizeFilename } from '../../utils/storage';
import os from 'os';
import path from 'path';

describe('API Health, Auth Schemas, and Storage Security', () => {
  it('validates registration and login schemas', () => {
    const valid = registerSchema.safeParse({
      name: 'Test Educator',
      email: 'Test@Example.com',
      password: 'Password123',
    });
    assert.equal(valid.success, true);
    if (valid.success) {
      assert.equal(valid.data.email, 'test@example.com');
    }

    const invalid = registerSchema.safeParse({
      name: 'A',
      email: 'bad-email',
      password: '123',
    });
    assert.equal(invalid.success, false);

    assert.equal(loginSchema.safeParse({ email: 'user@test.com', password: 'secret' }).success, true);
    assert.equal(loginSchema.safeParse({ email: 'user@test.com', password: '' }).success, false);
  });

  it('sanitizes filenames and rejects path traversal in storage keys', () => {
    assert.equal(sanitizeFilename('../../evil/../paper (1).pdf'), 'paper_1_.pdf');
    assert.equal(computeSha256(Buffer.from('pyq-studio')).length, 64);

    const provider = new LocalStorageProvider(path.join(os.tmpdir(), 'pyq-studio-test-storage'));
    assert.throws(() => provider.resolveLocalPath('uploads/../../secret.txt'));
    assert.throws(() => provider.resolveLocalPath('unknownbucket/file.pdf'));
  });

  it('serves /api/health and enforces auth on protected endpoints', async () => {
    const app = createApp();
    const healthRes = await request(app).get('/api/health');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.body.status, 'ok');

    const unauthDocs = await request(app).get('/api/documents');
    assert.equal(unauthDocs.status, 401);

    const unauthAdmin = await request(app).get('/api/admin/users');
    assert.equal(unauthAdmin.status, 401);
  });
});
