import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import request from 'supertest';
import { createApp } from '../../app';
import { reorderQuestionBankSchema } from '../question-banks/question-banks.controller';
import { bulkQuestionActionSchema } from './questions.schemas';

describe('Questions Bulk Action Validation & Security', () => {
  it('validates bulkQuestionActionSchema and reorderQuestionBankSchema', () => {
    const sampleId = '11111111-1111-4111-8111-111111111111';
    const subjectId = '22222222-2222-4222-8222-222222222222';

    assert.equal(
      bulkQuestionActionSchema.safeParse({
        questionIds: [sampleId],
        subjectId,
        chapterId: null,
      }).success,
      true,
    );

    assert.equal(
      bulkQuestionActionSchema.safeParse({
        questionIds: [sampleId],
        autoNumber: true,
      }).success,
      true,
    );

    assert.equal(
      reorderQuestionBankSchema.safeParse({ mode: 'source' }).success,
      true,
    );

    assert.equal(
      bulkQuestionActionSchema.safeParse({
        questionIds: [sampleId],
        verificationStatus: 'VERIFIED',
        onlyUnflagged: true,
      }).success,
      true,
    );

    // Rejects empty update payload with no target fields
    assert.equal(
      bulkQuestionActionSchema.safeParse({
        questionIds: [sampleId],
      }).success,
      false,
    );

    // Rejects empty questionIds list
    assert.equal(
      bulkQuestionActionSchema.safeParse({
        questionIds: [],
        verificationStatus: 'VERIFIED',
      }).success,
      false,
    );
  });

  it('requires authentication on POST /api/questions/bulk-action', async () => {
    const app = createApp();
    const res = await request(app)
      .post('/api/questions/bulk-action')
      .send({
        questionIds: ['11111111-1111-4111-8111-111111111111'],
        verificationStatus: 'VERIFIED',
      });
    assert.equal(res.status, 401);
  });
});
