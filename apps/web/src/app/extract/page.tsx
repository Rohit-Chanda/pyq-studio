'use client';

import {
  AlertTriangle,
  CheckCircle,
  ChevronLeft,
  ChevronRight,
  FolderPlus,
  Plus,
  Save,
  Trash2,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { StatusBadge } from '../../components/StatusBadge';
import { apiFetch, getApiUrl, getStoredToken } from '../../services/api';
import type {
  DocumentItem,
  QuestionBankSummary,
  QuestionOptionDTO,
  QuestionWithRelations,
  SubjectItem,
} from '../../types';

function ExtractEditorContent() {
  const searchParams = useSearchParams();
  const initialDocId = searchParams.get('documentId') || '';

  const [questions, setQuestions] = useState<QuestionWithRelations[]>([]);
  const [total, setTotal] = useState(0);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [banks, setBanks] = useState<QuestionBankSummary[]>([]);

  const [filterDocId, setFilterDocId] = useState(initialDocId);
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [filterVerification, setFilterVerification] = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterNeedsReview, setFilterNeedsReview] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [targetBankId, setTargetBankId] = useState('');
  const [imageError, setImageError] = useState(false);
  const [showHindiFields, setShowHindiFields] = useState(false);

  // Editable draft state for current question
  const [draft, setDraft] = useState<{
    questionNumber: string;
    questionType: 'MCQ_SINGLE' | 'MCQ_MULTI' | 'NUMERICAL' | 'SUBJECTIVE';
    questionCategory: 'PYQ' | 'PRACTICE';
    sourceSection: string;
    textEn: string;
    textHi: string;
    examName: string;
    examYear: string;
    examDate: string;
    examShift: string;
    subjectId: string;
    chapterId: string;
    needsReview: boolean;
    options: QuestionOptionDTO[];
    correctOptionLabels: string;
    correctAnswerTextEn: string;
    explanationEn: string;
    explanationHi: string;
  } | null>(null);

  const loadMetadata = useCallback(async () => {
    try {
      const [docsRes, subjRes, banksRes] = await Promise.all([
        apiFetch<{ documents: DocumentItem[] }>('/documents'),
        apiFetch<{ subjects: SubjectItem[] }>('/subjects', { auth: false }),
        apiFetch<{ questionBanks: QuestionBankSummary[] }>('/question-banks'),
      ]);
      setDocuments(docsRes.documents);
      setSubjects(subjRes.subjects);
      setBanks(banksRes.questionBanks);
      if (banksRes.questionBanks.length > 0 && !targetBankId) {
        setTargetBankId(banksRes.questionBanks[0].id);
      }
    } catch {
      // handled in main load
    }
  }, [targetBankId]);

  const loadQuestions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set('limit', '100');
      params.set('sortBy', 'sourcePage');
      if (filterDocId) params.set('documentId', filterDocId);
      if (filterSubjectId) params.set('subjectId', filterSubjectId);
      if (filterVerification) params.set('verificationStatus', filterVerification);
      if (filterCategory) params.set('questionCategory', filterCategory);
      if (filterNeedsReview) params.set('needsReview', 'true');
      if (searchQuery.trim()) params.set('search', searchQuery.trim());

      const res = await apiFetch<{ questions: QuestionWithRelations[]; total: number }>(
        `/questions?${params.toString()}`,
      );
      setQuestions(res.questions);
      setTotal(res.total);
      setActiveIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load questions');
    } finally {
      setLoading(false);
    }
  }, [filterDocId, filterSubjectId, filterVerification, filterCategory, filterNeedsReview, searchQuery]);

  useEffect(() => {
    loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    loadQuestions();
  }, [loadQuestions]);

  const currentQuestion = questions[activeIndex] || null;

  useEffect(() => {
    setImageError(false);
    if (!currentQuestion) {
      setDraft(null);
      return;
    }
    setShowHindiFields(Boolean(currentQuestion.textHi && currentQuestion.textHi.trim()));
    setDraft({
      questionNumber: currentQuestion.questionNumber || '',
      questionType: currentQuestion.questionType,
      questionCategory: currentQuestion.questionCategory || 'PYQ',
      sourceSection: currentQuestion.sourceSection || '',
      textEn: currentQuestion.textEn || '',
      textHi: currentQuestion.textHi || '',
      examName: currentQuestion.examName || '',
      examYear: currentQuestion.examYear ? String(currentQuestion.examYear) : '',
      examDate: currentQuestion.examDate || '',
      examShift: currentQuestion.examShift || '',
      subjectId: currentQuestion.subjectId || '',
      chapterId: currentQuestion.chapterId || '',
      needsReview: currentQuestion.needsReview,
      options: (currentQuestion.options || []).map((o, idx) => ({
        label: o.label,
        textEn: o.textEn || '',
        textHi: o.textHi || '',
        orderIndex: idx,
      })),
      correctOptionLabels: currentQuestion.answerKey?.correctOptionLabels || '',
      correctAnswerTextEn: currentQuestion.answerKey?.correctAnswerTextEn || '',
      explanationEn: currentQuestion.answerKey?.explanationEn || '',
      explanationHi: currentQuestion.answerKey?.explanationHi || '',
    });
  }, [currentQuestion]);

  const saveCurrentQuestion = async (andVerify = false) => {
    if (!currentQuestion || !draft) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const payload = {
        questionNumber: draft.questionNumber || null,
        questionType: draft.questionType,
        questionCategory: draft.questionCategory,
        sourceSection: draft.sourceSection || null,
        textEn: draft.textEn || null,
        textHi: draft.textHi || null,
        examName: draft.examName || null,
        examYear: draft.examYear ? Number(draft.examYear) : null,
        examDate: draft.examDate || null,
        examShift: draft.examShift || null,
        subjectId: draft.subjectId || null,
        chapterId: draft.chapterId || null,
        needsReview: andVerify ? false : draft.needsReview,
        options: draft.options.map((o, idx) => ({
          label: o.label.trim().toUpperCase() || String.fromCharCode(65 + idx),
          textEn: o.textEn || null,
          textHi: o.textHi || null,
          orderIndex: idx,
        })),
        answerKey: {
          correctOptionLabels: draft.correctOptionLabels.trim().toUpperCase() || null,
          correctAnswerTextEn: draft.correctAnswerTextEn || null,
          explanationEn: draft.explanationEn || null,
          explanationHi: draft.explanationHi || null,
        },
      };

      const res = await apiFetch<{ question: QuestionWithRelations }>(
        `/questions/${currentQuestion.id}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        },
      );

      let updatedQ = res.question;
      if (andVerify) {
        const verRes = await apiFetch<{ question: QuestionWithRelations }>(
          `/questions/${currentQuestion.id}/verify`,
          {
            method: 'POST',
            body: JSON.stringify({
              verificationStatus: 'VERIFIED',
              verifyAnswerKey: Boolean(draft.correctOptionLabels.trim() || draft.correctAnswerTextEn.trim()),
            }),
          },
        );
        updatedQ = verRes.question;
      }

      setQuestions((prev) =>
        prev.map((q) => (q.id === updatedQ.id ? updatedQ : q)),
      );
      setNotice(andVerify ? 'Question saved and marked VERIFIED.' : 'Question saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save question');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCurrent = async () => {
    if (!currentQuestion) return;
    if (!window.confirm('Delete this extracted question permanently?')) return;
    try {
      await apiFetch(`/questions/${currentQuestion.id}`, { method: 'DELETE' });
      const nextList = questions.filter((q) => q.id !== currentQuestion.id);
      setQuestions(nextList);
      setTotal((prev) => Math.max(0, prev - 1));
      setActiveIndex((idx) => Math.min(idx, Math.max(0, nextList.length - 1)));
      setNotice('Question deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete question');
    }
  };

  const handleAddToBank = async () => {
    if (!currentQuestion || !targetBankId) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ addedCount: number; skippedDuplicates: number }>(
        `/question-banks/${targetBankId}/questions`,
        {
          method: 'POST',
          body: JSON.stringify({ questionIds: [currentQuestion.id] }),
        },
      );
      if (res.addedCount > 0) {
        setNotice('Added question to selected Question Bank.');
      } else {
        setNotice('Question already exists in that Question Bank (duplicate prevented).');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add question to bank');
    }
  };

  const handleAddAllFilteredToBank = async () => {
    if (!targetBankId || questions.length === 0) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ addedCount: number; skippedDuplicates: number }>(
        `/question-banks/${targetBankId}/questions`,
        {
          method: 'POST',
          body: JSON.stringify({ questionIds: questions.map((q) => q.id) }),
        },
      );
      setNotice(
        `Added ${res.addedCount} question(s) to Question Bank (${res.skippedDuplicates} duplicate(s) skipped).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add filtered questions to bank');
    }
  };

  const token = getStoredToken();
  const activeSubject = subjects.find((s) => s.id === draft?.subjectId);
  const pageImageUrl =
    currentQuestion?.documentId && currentQuestion?.sourcePageNumber && token
      ? `${getApiUrl(`/documents/${currentQuestion.documentId}/pages/${currentQuestion.sourcePageNumber}/image`)}?token=${encodeURIComponent(token)}`
      : null;

  const pdfViewerUrl =
    currentQuestion?.documentId && token
      ? `${getApiUrl(`/documents/${currentQuestion.documentId}/file`)}?token=${encodeURIComponent(token)}#page=${currentQuestion.sourcePageNumber || 1}`
      : null;

  const diagramFilename = currentQuestion?.diagramImageKey
    ? currentQuestion.diagramImageKey.split('/').pop()
    : null;
  const diagramUrl =
    currentQuestion?.documentId && diagramFilename && token
      ? `${getApiUrl(`/documents/${currentQuestion.documentId}/diagrams/${encodeURIComponent(diagramFilename)}`)}?token=${encodeURIComponent(token)}`
      : null;

  return (
    <AppShell title="Extract & Review Questions">
      <div className="pyq-card p-3 mb-3">
        <div className="row g-2 align-items-end">
          <div className="col-md-3">
            <label className="form-label small fw-semibold mb-1">Source PDF</label>
            <select
              className="form-select form-select-sm"
              value={filterDocId}
              onChange={(e) => setFilterDocId(e.target.value)}
            >
              <option value="">All Documents</option>
              {documents.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.originalFilename}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold mb-1">Subject</label>
            <select
              className="form-select form-select-sm"
              value={filterSubjectId}
              onChange={(e) => setFilterSubjectId(e.target.value)}
            >
              <option value="">All Subjects</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold mb-1">Category</label>
            <select
              className="form-select form-select-sm"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
            >
              <option value="">All (PYQ + Practice)</option>
              <option value="PYQ">PYQ Only</option>
              <option value="PRACTICE">Practice Only</option>
            </select>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold mb-1">Verification</label>
            <select
              className="form-select form-select-sm"
              value={filterVerification}
              onChange={(e) => setFilterVerification(e.target.value)}
            >
              <option value="">All</option>
              <option value="UNVERIFIED">Unverified</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </div>
          <div className="col-md-2">
            <label className="form-label small fw-semibold mb-1">Search Text / Exam</label>
            <input
              type="text"
              className="form-control form-control-sm"
              placeholder="Search question or exam..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="col-md-1">
            <div className="form-check">
              <input
                id="needsReviewFilter"
                type="checkbox"
                className="form-check-input"
                checked={filterNeedsReview}
                onChange={(e) => setFilterNeedsReview(e.target.checked)}
              />
              <label htmlFor="needsReviewFilter" className="form-check-label small">
                Review
              </label>
            </div>
          </div>
        </div>
      </div>

      {error && <div className="alert alert-danger py-2 small">{error}</div>}
      {notice && <div className="alert alert-success py-2 small">{notice}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" />
        </div>
      ) : !currentQuestion || !draft ? (
        <div className="pyq-card p-5 text-center text-muted-pyq">
          No extracted questions match the selected filters. Upload a PDF and run extraction in PDF Manager.
        </div>
      ) : (
        <>
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                disabled={activeIndex === 0}
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              >
                <ChevronLeft size={15} />
                <span>Previous</span>
              </button>
              <span className="small fw-semibold">
                Question {activeIndex + 1} of {questions.length} (Total matching: {total})
              </span>
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                disabled={activeIndex >= questions.length - 1}
                onClick={() => setActiveIndex((i) => Math.min(questions.length - 1, i + 1))}
              >
                <span>Next</span>
                <ChevronRight size={15} />
              </button>
            </div>

            <div className="d-flex align-items-center gap-2">
              <select
                className="form-select form-select-sm"
                style={{ maxWidth: '220px' }}
                value={targetBankId}
                onChange={(e) => setTargetBankId(e.target.value)}
              >
                <option value="">Select Question Bank...</option>
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                disabled={!targetBankId}
                onClick={handleAddToBank}
              >
                <FolderPlus size={14} />
                <span>Add to Bank</span>
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary d-inline-flex align-items-center gap-1"
                disabled={!targetBankId || questions.length === 0}
                onClick={handleAddAllFilteredToBank}
                title="Add all currently filtered questions to the selected Question Bank"
              >
                <FolderPlus size={14} />
                <span>Add All ({questions.length})</span>
              </button>
            </div>
          </div>

          <div className="row g-3">
            {/* LEFT: Original Source Preview */}
            <div className="col-lg-5">
              <div className="pyq-card p-3 h-100">
                <div className="d-flex justify-content-between align-items-center mb-2">
                  <div>
                    <h2 className="h6 fw-bold mb-0">Source Page Preview</h2>
                    {currentQuestion.document?.originalFilename && (
                      <div className="small text-muted-pyq text-truncate" style={{ maxWidth: '240px' }}>
                        {currentQuestion.document.originalFilename}
                      </div>
                    )}
                  </div>
                  <div className="d-flex align-items-center gap-2">
                    <span className="badge bg-light text-dark border">
                      Page {currentQuestion.sourcePageNumber || '?'}
                      {currentQuestion.sourcePageEnd &&
                      currentQuestion.sourcePageEnd !== currentQuestion.sourcePageNumber
                        ? `–${currentQuestion.sourcePageEnd}`
                        : ''}
                    </span>
                    <span
                      className={`badge ${
                        currentQuestion.extractionConfidence >= 0.8
                          ? 'bg-success'
                          : 'bg-warning text-dark'
                      }`}
                    >
                      {Math.round(currentQuestion.extractionConfidence * 100)}% conf
                    </span>
                  </div>
                </div>

                {currentQuestion.needsReview && (
                  <div className="alert alert-warning py-2 small d-flex align-items-center gap-2 mb-2">
                    <AlertTriangle size={15} />
                    <span>
                      Flagged for review
                      {currentQuestion.extractionNotes ? `: ${currentQuestion.extractionNotes}` : ''}
                    </span>
                  </div>
                )}

                {pageImageUrl && !imageError ? (
                  <div className="border rounded overflow-hidden bg-light mb-3 text-center">
                    <img
                      src={pageImageUrl}
                      alt={`Source page ${currentQuestion.sourcePageNumber}`}
                      className="img-fluid"
                      style={{ maxHeight: '520px', objectFit: 'contain' }}
                      onError={() => setImageError(true)}
                    />
                  </div>
                ) : pdfViewerUrl ? (
                  <div className="border rounded overflow-hidden mb-3" style={{ height: '420px' }}>
                    <iframe
                      src={pdfViewerUrl}
                      title="Source PDF"
                      className="w-100 h-100 border-0"
                    />
                  </div>
                ) : (
                  <div className="p-4 text-center text-muted-pyq border rounded mb-3 small">
                    Source preview unavailable.
                  </div>
                )}

                {diagramUrl && (
                  <div className="mb-3">
                    <div className="small fw-semibold mb-1">Extracted Page Diagram</div>
                    <img
                      src={diagramUrl}
                      alt="Extracted diagram"
                      className="img-thumbnail"
                      style={{ maxHeight: '160px' }}
                    />
                  </div>
                )}

                <div>
                  <div className="small fw-semibold text-muted-pyq mb-1">Raw Extracted Text</div>
                  <pre
                    className="p-2 bg-light border rounded small mb-0 devanagari-text"
                    style={{ maxHeight: '180px', overflowY: 'auto', whiteSpace: 'pre-wrap' }}
                  >
                    {currentQuestion.rawExtractedText || '—'}
                  </pre>
                </div>
              </div>
            </div>

            {/* RIGHT: Editable Question Form */}
            <div className="col-lg-7">
              <div className="pyq-card p-3">
                <div className="d-flex justify-content-between align-items-center mb-3">
                  <div className="d-flex align-items-center gap-2 flex-wrap">
                    <h2 className="h6 fw-bold mb-0">Question Editor</h2>
                    <StatusBadge status={currentQuestion.verificationStatus} />
                    <span
                      className={`badge ${
                        currentQuestion.questionCategory === 'PRACTICE'
                          ? 'bg-info text-dark'
                          : 'bg-primary'
                      }`}
                    >
                      {currentQuestion.questionCategory === 'PRACTICE' ? 'Practice' : 'PYQ'}
                    </span>
                    {currentQuestion.sourceSection && (
                      <span className="badge bg-light text-dark border">
                        {currentQuestion.sourceSection}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger d-inline-flex align-items-center gap-1"
                    onClick={handleDeleteCurrent}
                  >
                    <Trash2 size={14} />
                    <span>Delete</span>
                  </button>
                </div>

                <div className="row g-2 mb-3">
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold">Q. No.</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={draft.questionNumber}
                      onChange={(e) => setDraft({ ...draft, questionNumber: e.target.value })}
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold">Category</label>
                    <select
                      className="form-select form-select-sm"
                      value={draft.questionCategory}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          questionCategory: e.target.value as 'PYQ' | 'PRACTICE',
                        })
                      }
                    >
                      <option value="PYQ">PYQ</option>
                      <option value="PRACTICE">Practice</option>
                    </select>
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold">Type</label>
                    <select
                      className="form-select form-select-sm"
                      value={draft.questionType}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          questionType: e.target.value as typeof draft.questionType,
                        })
                      }
                    >
                      <option value="MCQ_SINGLE">MCQ (Single)</option>
                      <option value="MCQ_MULTI">MCQ (Multi)</option>
                      <option value="NUMERICAL">Numerical</option>
                      <option value="SUBJECTIVE">Subjective</option>
                    </select>
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold">Subject</label>
                    <select
                      className="form-select form-select-sm"
                      value={draft.subjectId}
                      onChange={(e) =>
                        setDraft({ ...draft, subjectId: e.target.value, chapterId: '' })
                      }
                    >
                      <option value="">Unassigned</option>
                      {subjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold">Chapter</label>
                    <select
                      className="form-select form-select-sm"
                      value={draft.chapterId}
                      onChange={(e) => setDraft({ ...draft, chapterId: e.target.value })}
                      disabled={!activeSubject}
                    >
                      <option value="">Unassigned</option>
                      {(activeSubject?.chapters || []).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="row g-2 mb-3">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold">Exam Name</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. NEET, UPSC CSE"
                      value={draft.examName}
                      onChange={(e) => setDraft({ ...draft, examName: e.target.value })}
                    />
                  </div>
                  <div className="col-md-2">
                    <label className="form-label small fw-semibold">Year</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={draft.examYear}
                      onChange={(e) => setDraft({ ...draft, examYear: e.target.value })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold">Exam Date</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. 12 Sep 2021"
                      value={draft.examDate}
                      onChange={(e) => setDraft({ ...draft, examDate: e.target.value })}
                    />
                  </div>
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold">Shift</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. Shift-1"
                      value={draft.examShift}
                      onChange={(e) => setDraft({ ...draft, examShift: e.target.value })}
                    />
                  </div>
                </div>

                <div className="mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-1">
                    <label className="form-label small fw-semibold mb-0">Question Text (English)</label>
                    <button
                      type="button"
                      className="btn btn-link btn-sm p-0 text-decoration-none"
                      onClick={() => setShowHindiFields((prev) => !prev)}
                    >
                      {showHindiFields ? 'Hide Hindi Fields' : 'Show Hindi Fields (Optional)'}
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    className="form-control form-control-sm"
                    value={draft.textEn}
                    onChange={(e) => setDraft({ ...draft, textEn: e.target.value })}
                  />
                </div>

                {showHindiFields && (
                  <div className="mb-3">
                    <label className="form-label small fw-semibold">Question Text (Hindi / Devanagari)</label>
                    <textarea
                      rows={3}
                      className="form-control form-control-sm devanagari-text"
                      value={draft.textHi}
                      onChange={(e) => setDraft({ ...draft, textHi: e.target.value })}
                    />
                  </div>
                )}

                <div className="mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <label className="form-label small fw-semibold mb-0">
                      Options ({draft.options.length})
                    </label>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                      onClick={() => {
                        const nextLabel = String.fromCharCode(65 + draft.options.length);
                        setDraft({
                          ...draft,
                          options: [
                            ...draft.options,
                            { label: nextLabel, textEn: '', textHi: '', orderIndex: draft.options.length },
                          ],
                        });
                      }}
                    >
                      <Plus size={13} />
                      <span>Add Option</span>
                    </button>
                  </div>

                  {draft.options.map((opt, idx) => (
                    <div key={idx} className="row g-2 align-items-center mb-2">
                      <div className="col-2 col-md-1">
                        <input
                          type="text"
                          className="form-control form-control-sm text-center fw-bold"
                          value={opt.label}
                          onChange={(e) => {
                            const next = [...draft.options];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setDraft({ ...draft, options: next });
                          }}
                        />
                      </div>
                      <div className={showHindiFields ? 'col-5' : 'col-9 col-md-10'}>
                        <input
                          type="text"
                          className="form-control form-control-sm"
                          placeholder="Option text (English)"
                          value={opt.textEn || ''}
                          onChange={(e) => {
                            const next = [...draft.options];
                            next[idx] = { ...next[idx], textEn: e.target.value };
                            setDraft({ ...draft, options: next });
                          }}
                        />
                      </div>
                      {showHindiFields && (
                        <div className="col-4 col-md-5">
                          <input
                            type="text"
                            className="form-control form-control-sm devanagari-text"
                            placeholder="विकल्प (Hindi)"
                            value={opt.textHi || ''}
                            onChange={(e) => {
                              const next = [...draft.options];
                              next[idx] = { ...next[idx], textHi: e.target.value };
                              setDraft({ ...draft, options: next });
                            }}
                          />
                        </div>
                      )}
                      <div className="col-1 text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-danger"
                          onClick={() => {
                            const next = draft.options.filter((_, i) => i !== idx);
                            setDraft({ ...draft, options: next });
                          }}
                          title="Remove option"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-top pt-3 mb-3">
                  <div className="row g-2 mb-2">
                    <div className="col-md-4">
                      <label className="form-label small fw-semibold">Correct Option Label</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        placeholder="e.g. A or A,C (blank if unknown)"
                        value={draft.correctOptionLabels}
                        onChange={(e) =>
                          setDraft({ ...draft, correctOptionLabels: e.target.value })
                        }
                      />
                    </div>
                    <div className="col-md-8">
                      <label className="form-label small fw-semibold">Correct Answer Text (Optional)</label>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        value={draft.correctAnswerTextEn}
                        onChange={(e) =>
                          setDraft({ ...draft, correctAnswerTextEn: e.target.value })
                        }
                      />
                    </div>
                  </div>
                  <div className="row g-2">
                    <div className={showHindiFields ? 'col-md-6' : 'col-12'}>
                      <label className="form-label small fw-semibold">Explanation (English)</label>
                      <textarea
                        rows={2}
                        className="form-control form-control-sm"
                        value={draft.explanationEn}
                        onChange={(e) => setDraft({ ...draft, explanationEn: e.target.value })}
                      />
                    </div>
                    {showHindiFields && (
                      <div className="col-md-6">
                        <label className="form-label small fw-semibold">Explanation (Hindi)</label>
                        <textarea
                          rows={2}
                          className="form-control form-control-sm devanagari-text"
                          value={draft.explanationHi}
                          onChange={(e) => setDraft({ ...draft, explanationHi: e.target.value })}
                        />
                      </div>
                    )}
                  </div>
                </div>

                <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                  <div className="form-check">
                    <input
                      id="needsReviewDraft"
                      type="checkbox"
                      className="form-check-input"
                      checked={draft.needsReview}
                      onChange={(e) => setDraft({ ...draft, needsReview: e.target.checked })}
                    />
                    <label htmlFor="needsReviewDraft" className="form-check-label small">
                      Keep flagged for review
                    </label>
                  </div>

                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                      onClick={() => saveCurrentQuestion(false)}
                    >
                      <Save size={14} />
                      <span>Save Draft</span>
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      className="btn btn-success btn-sm d-inline-flex align-items-center gap-1"
                      onClick={() => saveCurrentQuestion(true)}
                    >
                      <CheckCircle size={14} />
                      <span>Save &amp; Mark Verified</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}

export default function ExtractPage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Extract & Review Questions">
          <div className="text-center py-5">
            <div className="spinner-border text-primary" />
          </div>
        </AppShell>
      }
    >
      <ExtractEditorContent />
    </Suspense>
  );
}
