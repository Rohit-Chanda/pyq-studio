'use client';

import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Play,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../components/AppShell';
import { QuestionStemText } from '../../components/QuestionStemText';
import { useAuth } from '../../hooks/useAuth';
import { apiFetch } from '../../services/api';
import type { QuestionBankSummary, SubjectItem } from '../../types';

interface PracticeQuestion {
  id: string;
  questionNumber: string | null;
  textEn: string | null;
  textHi: string | null;
  examName: string | null;
  examYear: number | null;
  options: Array<{ id: string; label: string; textEn: string | null; textHi: string | null }>;
  answerKey?: {
    correctOptionLabels: string | null;
    explanationEn: string | null;
    explanationHi: string | null;
  } | null;
}

interface PracticeBreakdownItem {
  questionId: string;
  textEn: string | null;
  textHi: string | null;
  options: Array<{ label: string; textEn: string | null; textHi: string | null }>;
  selectedOptionLabel: string | null;
  isCorrect: boolean | null;
  correctOptionLabels: string | null;
  explanationEn: string | null;
  explanationHi: string | null;
}

function PracticeContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();
  const initialBankId = searchParams.get('questionBankId') || '';

  const [banks, setBanks] = useState<QuestionBankSummary[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [history, setHistory] = useState<
    Array<{
      id: string;
      score: number;
      maxScore: number;
      status: string;
      createdAt: string;
      practiceTest: { title: string };
    }>
  >([]);

  const [selectedBankId, setSelectedBankId] = useState(initialBankId);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [selectedChapterId, setSelectedChapterId] = useState('');
  const [mode, setMode] = useState<'TEST' | 'REVIEW'>('TEST');
  const [limit, setLimit] = useState(20);

  const [attempt, setAttempt] = useState<{
    id: string;
    title: string;
    mode: 'TEST' | 'REVIEW';
    totalQuestions: number;
  } | null>(null);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{
    summary: {
      score: number;
      maxScore: number;
      correctCount: number;
      incorrectCount: number;
      unansweredCount: number;
    };
    breakdown: PracticeBreakdownItem[];
  } | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSetup = useCallback(async () => {
    try {
      const [publicBanksRes, subjRes] = await Promise.all([
        apiFetch<{ questionBanks: QuestionBankSummary[] }>('/public/question-banks', { auth: false }),
        apiFetch<{ subjects: SubjectItem[] }>('/subjects', { auth: false }),
      ]);

      let allBanks = publicBanksRes.questionBanks;
      if (user) {
        const [myBanksRes, histRes] = await Promise.all([
          apiFetch<{ questionBanks: QuestionBankSummary[] }>('/question-banks'),
          apiFetch<{ attempts: typeof history }>('/practice/history'),
        ]);
        const seen = new Set(myBanksRes.questionBanks.map((b) => b.id));
        allBanks = [
          ...myBanksRes.questionBanks,
          ...publicBanksRes.questionBanks.filter((b) => !seen.has(b.id)),
        ];
        setHistory(histRes.attempts);
      }
      setBanks(allBanks);
      setSubjects(subjRes.subjects);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load practice options');
    }
  }, [user]);

  useEffect(() => {
    loadSetup();
  }, [loadSetup]);

  const handleStartTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const res = await apiFetch<{
        attempt: NonNullable<typeof attempt>;
        questions: PracticeQuestion[];
      }>('/practice/start', {
        method: 'POST',
        auth: Boolean(user),
        body: JSON.stringify({
          questionBankId: selectedBankId || undefined,
          subjectId: selectedSubjectId || undefined,
          chapterId: selectedChapterId || undefined,
          mode,
          limit,
        }),
      });
      setAttempt(res.attempt);
      setQuestions(res.questions);
      setCurrentIdx(0);
      setAnswers({});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start practice test');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitTest = async () => {
    if (!attempt) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<NonNullable<typeof result>>(`/practice/${attempt.id}/submit`, {
        method: 'POST',
        auth: Boolean(user),
        body: JSON.stringify({
          responses: questions.map((q) => ({
            questionId: q.id,
            selectedOptionLabel: answers[q.id] || null,
          })),
        }),
      });
      setResult(res);
      if (user) await loadSetup();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit test');
    } finally {
      setLoading(false);
    }
  };

  const activeSubject = subjects.find((s) => s.id === selectedSubjectId);
  const activeQuestion = questions[currentIdx];

  return (
    <AppShell title="Practice Mode" requireAuth={false}>
      {error && <div className="alert alert-danger py-2 small">{error}</div>}

      {!attempt && !result && (
        <div className="row g-4">
          <div className="col-lg-7">
            <div className="pyq-card p-4">
              <h2 className="h5 fw-bold mb-3">Start Practice Test</h2>
              <form onSubmit={handleStartTest}>
                <div className="mb-3">
                  <label className="form-label small fw-semibold">Question Bank (Recommended)</label>
                  <select
                    className="form-select"
                    value={selectedBankId}
                    onChange={(e) => setSelectedBankId(e.target.value)}
                  >
                    <option value="">Filter by Subject / Chapter instead</option>
                    {banks.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.title} ({b._count?.items ?? 0} questions)
                      </option>
                    ))}
                  </select>
                </div>

                {!selectedBankId && (
                  <div className="row g-3 mb-3">
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Subject</label>
                      <select
                        className="form-select"
                        value={selectedSubjectId}
                        onChange={(e) => {
                          setSelectedSubjectId(e.target.value);
                          setSelectedChapterId('');
                        }}
                      >
                        <option value="">All Available Subjects</option>
                        {subjects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="col-md-6">
                      <label className="form-label small fw-semibold">Chapter</label>
                      <select
                        className="form-select"
                        value={selectedChapterId}
                        onChange={(e) => setSelectedChapterId(e.target.value)}
                        disabled={!activeSubject}
                      >
                        <option value="">All Chapters</option>
                        {(activeSubject?.chapters || []).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                <div className="row g-3 mb-4">
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Mode</label>
                    <select
                      className="form-select"
                      value={mode}
                      onChange={(e) => setMode(e.target.value as 'TEST' | 'REVIEW')}
                    >
                      <option value="TEST">Test Mode (Answers hidden until submit)</option>
                      <option value="REVIEW">Answer Review Mode (Show answers &amp; explanations)</option>
                    </select>
                  </div>
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold">Max Questions</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      className="form-control"
                      value={limit}
                      onChange={(e) => setLimit(Number(e.target.value) || 20)}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn btn-primary d-inline-flex align-items-center gap-2"
                >
                  <Play size={16} />
                  <span>{loading ? 'Preparing...' : 'Start Practice'}</span>
                </button>
              </form>
            </div>
          </div>

          <div className="col-lg-5">
            <div className="pyq-card p-4 h-100">
              <h2 className="h6 fw-bold mb-3">Recent Test History</h2>
              {!user ? (
                <div className="small text-muted-pyq">
                  Sign in to save your practice test history across sessions. Public visitors can still take tests from the Public Library!
                </div>
              ) : history.length === 0 ? (
                <div className="small text-muted-pyq">No practice attempts yet.</div>
              ) : (
                <div className="d-flex flex-column gap-2">
                  {history.map((att) => (
                    <div key={att.id} className="border rounded p-2 small d-flex justify-content-between">
                      <div>
                        <div className="fw-semibold">{att.practiceTest.title}</div>
                        <div className="text-muted-pyq" style={{ fontSize: '0.75rem' }}>
                          {new Date(att.createdAt).toLocaleString()}
                        </div>
                      </div>
                      <div className="fw-bold text-primary">
                        {att.score}/{att.maxScore}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {attempt && activeQuestion && !result && (
        <div className="pyq-card p-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 border-bottom pb-3">
            <div>
              <h2 className="h5 fw-bold mb-0">{attempt.title}</h2>
              <div className="small text-muted-pyq">
                Question {currentIdx + 1} of {questions.length} ·{' '}
                {attempt.mode === 'TEST' ? 'Exam Test Mode' : 'Answer Review Mode'}
              </div>
            </div>

            <button
              type="button"
              disabled={loading}
              className="btn btn-success d-inline-flex align-items-center gap-2"
              onClick={handleSubmitTest}
            >
              <Send size={15} />
              <span>Submit Test</span>
            </button>
          </div>

          <div className="mb-3 d-flex flex-wrap gap-1">
            {questions.map((q, idx) => (
              <button
                key={q.id}
                type="button"
                className={`btn btn-sm ${
                  idx === currentIdx
                    ? 'btn-primary'
                    : answers[q.id]
                      ? 'btn-outline-success'
                      : 'btn-outline-secondary'
                }`}
                onClick={() => setCurrentIdx(idx)}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <div className="p-3 border rounded bg-light mb-3">
            {activeQuestion.examName && (
              <div className="small fw-semibold text-primary mb-1">[{activeQuestion.examName}]</div>
            )}
            {activeQuestion.textEn && (
              <QuestionStemText text={activeQuestion.textEn} className="fs-6 fw-medium mb-2" />
            )}
            {activeQuestion.textHi && (
              <div className="fs-6 devanagari-text text-dark">{activeQuestion.textHi}</div>
            )}
          </div>

          <div className="d-flex flex-column gap-2 mb-4">
            {activeQuestion.options.map((opt) => {
              const selected = answers[activeQuestion.id] === opt.label;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`text-start p-3 rounded border btn ${
                    selected ? 'border-primary bg-primary bg-opacity-10' : 'bg-white'
                  }`}
                  onClick={() =>
                    setAnswers((prev) => ({ ...prev, [activeQuestion.id]: opt.label }))
                  }
                >
                  <span className="fw-bold me-2">({opt.label})</span>
                  <span>{opt.textEn || ''}</span>
                  {opt.textEn && opt.textHi ? ' / ' : ''}
                  <span className="devanagari-text">{opt.textHi || ''}</span>
                </button>
              );
            })}
          </div>

          {attempt.mode === 'REVIEW' && activeQuestion.answerKey && (
            <div className="alert alert-info small mb-4">
              <div>
                <strong>Answer:</strong>{' '}
                {activeQuestion.answerKey.correctOptionLabels || 'Not verified'}
              </div>
              {activeQuestion.answerKey.explanationEn && (
                <div className="mt-1">{activeQuestion.answerKey.explanationEn}</div>
              )}
              {activeQuestion.answerKey.explanationHi && (
                <div className="mt-1 devanagari-text">{activeQuestion.answerKey.explanationHi}</div>
              )}
            </div>
          )}

          <div className="d-flex justify-content-between">
            <button
              type="button"
              className="btn btn-outline-secondary d-inline-flex align-items-center gap-1"
              disabled={currentIdx === 0}
              onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft size={16} />
              <span>Previous</span>
            </button>
            <button
              type="button"
              className="btn btn-primary d-inline-flex align-items-center gap-1"
              disabled={currentIdx >= questions.length - 1}
              onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
            >
              <span>Next</span>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {result && (
        <div className="pyq-card p-4">
          <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
            <div>
              <h2 className="h4 fw-bold mb-1">Test Results</h2>
              <div className="text-muted-pyq small">
                Score: <strong>{result.summary.score} / {result.summary.maxScore}</strong> · Correct:{' '}
                <span className="text-success fw-semibold">{result.summary.correctCount}</span> ·
                Incorrect: <span className="text-danger fw-semibold">{result.summary.incorrectCount}</span> ·
                Unanswered: {result.summary.unansweredCount}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-outline-primary d-inline-flex align-items-center gap-2"
              onClick={() => {
                setAttempt(null);
                setResult(null);
                setQuestions([]);
              }}
            >
              <RotateCcw size={15} />
              <span>New Practice Test</span>
            </button>
          </div>

          <div className="d-flex flex-column gap-3">
            {result.breakdown.map((item, idx) => (
              <div key={item.questionId} className="border rounded p-3">
                <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                  <div className="fw-semibold">
                    Q{idx + 1}. {item.textEn || item.textHi}
                  </div>
                  {item.isCorrect === true ? (
                    <span className="badge bg-success d-inline-flex align-items-center gap-1">
                      <CheckCircle2 size={13} /> Correct
                    </span>
                  ) : item.isCorrect === false ? (
                    <span className="badge bg-danger d-inline-flex align-items-center gap-1">
                      <XCircle size={13} /> Incorrect
                    </span>
                  ) : (
                    <span className="badge bg-secondary">Unanswered / Unkeyed</span>
                  )}
                </div>
                <div className="small mb-1">
                  Your Answer: <strong>{item.selectedOptionLabel || 'None'}</strong> · Correct Answer:{' '}
                  <strong className="text-success">{item.correctOptionLabels || 'Not set'}</strong>
                </div>
                {item.explanationEn && (
                  <div className="small text-muted-pyq">Explanation: {item.explanationEn}</div>
                )}
                {item.explanationHi && (
                  <div className="small text-muted-pyq devanagari-text">{item.explanationHi}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function PracticePage() {
  return (
    <Suspense
      fallback={
        <AppShell title="Practice Mode" requireAuth={false}>
          <div className="text-center py-5">
            <div className="spinner-border text-primary" />
          </div>
        </AppShell>
      }
    >
      <PracticeContent />
    </Suspense>
  );
}
