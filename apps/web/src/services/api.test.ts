import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getApiUrl } from './api';

describe('Web API Service Helpers', () => {
  it('constructs full API URLs from path', () => {
    const url = getApiUrl('/health');
    assert.ok(url.endsWith('/api/health'));
  });
});
