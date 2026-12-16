'use client';

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle,
  CheckSquare,
  Download,
  FileText,
  KeyRound,
  Pencil,
  Plus,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../../../components/AppShell';
import { QuestionStemText } from '../../../components/QuestionStemText';
import { StatusBadge } from '../../../components/StatusBadge';
import { useAuth } from '../../../hooks/useAuth';
import { apiFetch, getApiUrl, getStoredToken } from '../../../services/api';
import type { QuestionBankSummary, QuestionOptionDTO, QuestionWithRelations } from '../../../types';

interface BankDetail extends QuestionBankSummary {
  items: Array<{
    id: string;
    sectionTitle: string | null;
    orderIndex: number;
    question: QuestionWithRelations;
  }>;
}

export default function QuestionBankDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const bankId = params.id;

  const [bank, setBank] = useState<BankDetail | null>(null);
  const [availableQuestions, setAvailableQuestions] = useState<QuestionWithRelations[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [includeUnverifiedInKey, setIncludeUnverifiedInKey] = useState(true);
  const [submissionNotes, setSubmissionNotes] = useState('');
  const [showAddPicker, setShowAddPicker] = useState(false);

  // Inline question editor state
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [showEditHindi, setShowEditHindi] = useState(false);
  const [editDraft, setEditDraft] = useState<{
    textEn: string;
    textHi: string;
    examName: string;
    examDate: string;
    examShift: string;
    options: QuestionOptionDTO[];
    correctOptionLabels: string;
    explanationEn: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadBank = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ questionBank: BankDetail }>(`/question-banks/${bankId}`);
      setBank(res.questionBank);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load question bank');
    } finally {
      setLoading(false);
    }
  }, [bankId]);

  useEffect(() => {
    loadBank();
  }, [loadBank]);

  const openAddPicker = async () => {
    setShowAddPicker((prev) => !prev);
    if (availableQuestions.length === 0) {
      try {
        const res = await apiFetch<{ questions: QuestionWithRelations[] }>('/questions?limit=100');
        setAvailableQuestions(res.questions);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load questions');
      }
    }
  };

  const handleAddSelected = async () => {
    if (selectedIds.length === 0) return;
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ addedCount: number; skippedDuplicates: number }>(
        `/question-banks/${bankId}/questions`,
        {
          method: 'POST',
          body: JSON.stringify({ questionIds: selectedIds }),
        },
      );
      setNotice(
        `Added ${res.addedCount} question(s). Skipped ${res.skippedDuplicates} duplicate(s).`,
      );
      setSelectedIds([]);
      setShowAddPicker(false);
      await loadBank();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add questions');
    }
  };

  const handleRemoveQuestion = async (questionId: string) => {
    try {
      await apiFetch(`/question-banks/${bankId}/questions/${questionId}`, {
        method: 'DELETE',
      });
      await loadBank();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove question');
    }
  };

  const handleSortBySourceOrder = async () => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ reorderedCount: number }>(
        `/question-banks/${bankId}/reorder`,
        {
          method: 'POST',
          body: JSON.stringify({ mode: 'source' }),
        },
      );
      await loadBank();
      setNotice(`Sorted ${res.reorderedCount} question(s) into original PDF order.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sort questions');
    }
  };

  const handleMoveItem = async (idx: number, direction: -1 | 1) => {
    if (!bank) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= bank.items.length) return;
    const nextItems = [...bank.items];
    const [moved] = nextItems.splice(idx, 1);
    nextItems.splice(targetIdx, 0, moved);

    setBank({ ...bank, items: nextItems });
    try {
      await apiFetch(`/question-banks/${bankId}/reorder`, {
        method: 'POST',
        body: JSON.stringify({
          mode: 'custom',
          orderedItemIds: nextItems.map((it) => it.id),
        }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder question');
      await loadBank();
    }
  };

  const startInlineEdit = (q: QuestionWithRelations) => {
    setError(null);
    setNotice(null);
    setEditingQuestionId(q.id);
    setShowEditHindi(Boolean(q.textHi && q.textHi.trim()));
    setEditDraft({
      textEn: q.textEn || '',
      textHi: q.textHi || '',
      examName: q.examName || '',
      examDate: q.examDate || '',
      examShift: q.examShift || '',
      options: (q.options || []).map((o, idx) => ({
        label: o.label,
        textEn: o.textEn || '',
        textHi: o.textHi || '',
        orderIndex: idx,
      })),
      correctOptionLabels: q.answerKey?.correctOptionLabels || '',
      explanationEn: q.answerKey?.explanationEn || '',
    });
  };

  const cancelInlineEdit = () => {
    setEditingQuestionId(null);
    setEditDraft(null);
  };

  const saveInlineEdit = async (andVerify: boolean) => {
    if (!editingQuestionId || !editDraft) return;
    setSavingEdit(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ question: QuestionWithRelations }>(
        `/questions/${editingQuestionId}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            textEn: editDraft.textEn || null,
            textHi: editDraft.textHi || null,
            examName: editDraft.examName || null,
            examDate: editDraft.examDate || null,
            examShift: editDraft.examShift || null,
            options: editDraft.options.map((o, idx) => ({
              label: o.label.trim().toUpperCase() || String.fromCharCode(65 + idx),
              textEn: o.textEn || null,
              textHi: o.textHi || null,
              orderIndex: idx,
            })),
            answerKey: {
              correctOptionLabels: editDraft.correctOptionLabels.trim().toUpperCase() || null,
              explanationEn: editDraft.explanationEn || null,
            },
          }),
        },
      );

      let updatedQ = res.question;
      if (andVerify) {
        const verRes = await apiFetch<{ question: QuestionWithRelations }>(
          `/questions/${editingQuestionId}/verify`,
          {
            method: 'POST',
            body: JSON.stringify({
              verificationStatus: 'VERIFIED',
              verifyAnswerKey: Boolean(editDraft.correctOptionLabels.trim()),
            }),
          },
        );
        updatedQ = verRes.question;
      }

      setBank((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.question.id === updatedQ.id ? { ...item, question: updatedQ } : item,
              ),
            }
          : prev,
      );
      setEditingQuestionId(null);
      setEditDraft(null);
      setNotice('Question updated directly in bank.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update question');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleExportPdf = async (type: 'paper' | 'key') => {
    setError(null);
    setNotice(null);
    setExporting(type);
    try {
      const endpoint =
        type === 'paper' ? '/export/question-paper' : '/export/answer-key';
      const res = await apiFetch<{
        exportedPdf: { id: string; title: string };
        downloadUrl: string;
      }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          questionBankId: bankId,
          includeUnverified: includeUnverifiedInKey,
        }),
      });
      setNotice(`Generated "${res.exportedPdf.title}".`);
      await loadBank();
      const token = getStoredToken();
      const url = `${getApiUrl(`/export/${res.exportedPdf.id}/download`)}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
      window.open(url, '_blank');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF export failed');
    } finally {
      setExporting(null);
    }
  };

  const handleSubmitPublication = async () => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/question-banks/${bankId}/submit-publication`, {
        method: 'POST',
        body: JSON.stringify({ submissionNotes: submissionNotes || undefined }),
      });
      setNotice('Submitted to Administrators for public approval.');
      await loadBank();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit for approval');
    }
  };

  const token = getStoredToken();

  return (
    <AppShell title={bank ? bank.title : 'Question Bank'}>
      {error && <div className="alert alert-danger py-2 small">{error}</div>}
      {notice && <div className="alert alert-success py-2 small">{notice}</div>}

      {loading ? (
        <div className="text-center py-5">
          <div className="spinner-border text-primary" />
        </div>
      ) : !bank ? null : (
        <div className="row g-4">
          <div className="col-lg-8">
            <div className="pyq-card p-3 mb-3">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
                <div>
                  <div className="d-flex align-items-center gap-2">
                    <h2 className="h5 fw-bold mb-0">{bank.title}</h2>
                    <StatusBadge status={bank.status} />
                  </div>
                  <div className="small text-muted-pyq mt-1">
                    {bank.subject?.name || 'General'}
                    {bank.chapter ? ` → ${bank.chapter.name}` : ''} · {bank.items.length} question(s)
                  </div>
                </div>
                <div className="d-flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                    disabled={bank.items.length < 2}
                    onClick={handleSortBySourceOrder}
                    title="Sort questions back into original PDF page & question order"
                  >
                    <ArrowUpDown size={14} />
                    <span>Sort by PDF Order</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                    onClick={openAddPicker}
                  >
                    <Plus size={14} />
                    <span>Add Questions</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-success d-inline-flex align-items-center gap-1"
                    disabled={bank.items.length === 0}
                    onClick={() => router.push(`/practice?questionBankId=${bank.id}`)}
                  >
                    <CheckSquare size={14} />
                    <span>Practice Test</span>
                  </button>
                </div>
              </div>

              {showAddPicker && (
                <div className="border rounded p-3 bg-light mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <div className="small fw-bold">
                      Select Extracted Questions to Add ({selectedIds.length} selected)
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={selectedIds.length === 0}
                      onClick={handleAddSelected}
                    >
                      Add Selected
                    </button>
                  </div>
                  <div style={{ maxHeight: '240px', overflowY: 'auto' }}>
                    {availableQuestions.map((q) => {
                      const alreadyInBank = bank.items.some((item) => item.question.id === q.id);
                      return (
                        <label
                          key={q.id}
                          className="d-flex align-items-start gap-2 p-2 border-bottom bg-white small"
                        >
                          <input
                            type="checkbox"
                            disabled={alreadyInBank}
                            checked={alreadyInBank || selectedIds.includes(q.id)}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedIds((prev) => [...prev, q.id]);
                              } else {
                                setSelectedIds((prev) => prev.filter((id) => id !== q.id));
                              }
                            }}
                          />
                          <div className="flex-grow-1">
                            <div>
                              <strong>{q.questionNumber ? `Q${q.questionNumber}. ` : ''}</strong>
                              {q.textEn || q.textHi || '(No text)'}
                            </div>
                            <div className="text-muted-pyq" style={{ fontSize: '0.74rem' }}>
                              {q.examName || 'No exam tag'} · Page {q.sourcePageNumber || '?'} ·{' '}
                              {alreadyInBank ? 'Already in bank' : q.verificationStatus}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              {bank.items.length === 0 ? (
                <div className="text-center text-muted-pyq small py-5">
                  No questions in this bank yet. Click &quot;Add Questions&quot; above or add from the{' '}
                  <Link href="/extract">Extract &amp; Review Editor</Link>.
                </div>
              ) : (
                <div className="d-flex flex-column gap-3">
                  {bank.items.map((item, idx) => {
                    const q = item.question;
                    const isEditing = editingQuestionId === q.id && editDraft !== null;
                    const canEdit = Boolean(user && (user.id === bank.userId || user.role === 'ADMIN'));
                    return (
                      <div key={item.id} className="border rounded p-3">
                        <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                          <div className="small fw-bold text-primary">
                            Q{idx + 1}.
                            {q.examName ? ` [${q.examName}]` : ''}
                          </div>
                          <div className="d-flex align-items-center gap-2">
                            {q.questionCategory === 'PRACTICE' && (
                              <span className="badge bg-info text-dark fw-medium">Practice</span>
                            )}
                            <StatusBadge status={q.verificationStatus} />
                            {canEdit && !isEditing && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary py-0 px-1"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveItem(idx, -1)}
                                  title="Move up"
                                >
                                  <ArrowUp size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary py-0 px-1"
                                  disabled={idx === bank.items.length - 1}
                                  onClick={() => handleMoveItem(idx, 1)}
                                  title="Move down"
                                >
                                  <ArrowDown size={12} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-secondary py-0 px-2 d-inline-flex align-items-center gap-1"
                                  onClick={() => startInlineEdit(q)}
                                  title="Edit question & options"
                                >
                                  <Pencil size={12} />
                                  <span style={{ fontSize: '0.75rem' }}>Edit</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger py-0 px-1"
                              onClick={() => handleRemoveQuestion(q.id)}
                              title="Remove from bank"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {isEditing && editDraft ? (
                          <div className="bg-light border rounded p-3 mt-2">
                            <div className="row g-2 mb-2">
                              <div className="col-md-5">
                                <label className="form-label small fw-semibold mb-1">Exam Name</label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={editDraft.examName}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, examName: e.target.value })
                                  }
                                />
                              </div>
                              <div className="col-md-4">
                                <label className="form-label small fw-semibold mb-1">Exam Date</label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={editDraft.examDate}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, examDate: e.target.value })
                                  }
                                />
                              </div>
                              <div className="col-md-3">
                                <label className="form-label small fw-semibold mb-1">Shift</label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={editDraft.examShift}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, examShift: e.target.value })
                                  }
                                />
                              </div>
                            </div>

                            <div className="mb-2">
                              <div className="d-flex justify-content-between align-items-center mb-1">
                                <label className="form-label small fw-semibold mb-0">
                                  Question Text (English)
                                </label>
                                <button
                                  type="button"
                                  className="btn btn-link btn-sm p-0 text-decoration-none"
                                  onClick={() => setShowEditHindi((prev) => !prev)}
                                >
                                  {showEditHindi ? 'Hide Hindi' : 'Show Hindi'}
                                </button>
                              </div>
                              <textarea
                                rows={3}
                                className="form-control form-control-sm"
                                value={editDraft.textEn}
                                onChange={(e) =>
                                  setEditDraft({ ...editDraft, textEn: e.target.value })
                                }
                              />
                            </div>

                            {showEditHindi && (
                              <div className="mb-2">
                                <label className="form-label small fw-semibold mb-1">
                                  Question Text (Hindi)
                                </label>
                                <textarea
                                  rows={2}
                                  className="form-control form-control-sm devanagari-text"
                                  value={editDraft.textHi}
                                  onChange={(e) =>
                                    setEditDraft({ ...editDraft, textHi: e.target.value })
                                  }
                                />
                              </div>
                            )}

                            <div className="mb-2">
                              <div className="d-flex justify-content-between align-items-center mb-1">
                                <label className="form-label small fw-semibold mb-0">
                                  Options ({editDraft.options.length})
                                </label>
                                <button
                                  type="button"
                                  className="btn btn-sm btn-outline-primary py-0 px-2"
                                  onClick={() => {
                                    const nextLabel = String.fromCharCode(
                                      65 + editDraft.options.length,
                                    );
                                    setEditDraft({
                                      ...editDraft,
                                      options: [
                                        ...editDraft.options,
                                        {
                                          label: nextLabel,
                                          textEn: '',
                                          textHi: '',
                                          orderIndex: editDraft.options.length,
                                        },
                                      ],
                                    });
                                  }}
                                >
                                  + Add Option
                                </button>
                              </div>
                              {editDraft.options.map((opt, optIdx) => (
                                <div key={optIdx} className="row g-2 align-items-center mb-1">
                                  <div className="col-2 col-md-1">
                                    <input
                                      type="text"
                                      className="form-control form-control-sm text-center fw-bold"
                                      value={opt.label}
                                      onChange={(e) => {
                                        const next = [...editDraft.options];
                                        next[optIdx] = { ...next[optIdx], label: e.target.value };
                                        setEditDraft({ ...editDraft, options: next });
                                      }}
                                    />
                                  </div>
                                  <div className={showEditHindi ? 'col-5' : 'col-9 col-md-10'}>
                                    <input
                                      type="text"
                                      className="form-control form-control-sm"
                                      value={opt.textEn || ''}
                                      onChange={(e) => {
                                        const next = [...editDraft.options];
                                        next[optIdx] = { ...next[optIdx], textEn: e.target.value };
                                        setEditDraft({ ...editDraft, options: next });
                                      }}
                                    />
                                  </div>
                                  {showEditHindi && (
                                    <div className="col-4 col-md-5">
                                      <input
                                        type="text"
                                        className="form-control form-control-sm devanagari-text"
                                        value={opt.textHi || ''}
                                        onChange={(e) => {
                                          const next = [...editDraft.options];
                                          next[optIdx] = {
                                            ...next[optIdx],
                                            textHi: e.target.value,
                                          };
                                          setEditDraft({ ...editDraft, options: next });
                                        }}
                                      />
                                    </div>
                                  )}
                                  <div className="col-1 text-end">
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-outline-danger py-0 px-1"
                                      onClick={() => {
                                        const next = editDraft.options.filter(
                                          (_, i) => i !== optIdx,
                                        );
                                        setEditDraft({ ...editDraft, options: next });
                                      }}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>

                            <div className="row g-2 mb-3">
                              <div className="col-md-4">
                                <label className="form-label small fw-semibold mb-1">
                                  Correct Option
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  placeholder="e.g. A"
                                  value={editDraft.correctOptionLabels}
                                  onChange={(e) =>
                                    setEditDraft({
                                      ...editDraft,
                                      correctOptionLabels: e.target.value,
                                    })
                                  }
                                />
                              </div>
                              <div className="col-md-8">
                                <label className="form-label small fw-semibold mb-1">
                                  Explanation (Optional)
                                </label>
                                <input
                                  type="text"
                                  className="form-control form-control-sm"
                                  value={editDraft.explanationEn}
                                  onChange={(e) =>
                                    setEditDraft({
                                      ...editDraft,
                                      explanationEn: e.target.value,
                                    })
                                  }
                                />
                              </div>
                            </div>

                            <div className="d-flex justify-content-end gap-2">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-secondary d-inline-flex align-items-center gap-1"
                                disabled={savingEdit}
                                onClick={cancelInlineEdit}
                              >
                                <X size={13} />
                                <span>Cancel</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-primary d-inline-flex align-items-center gap-1"
                                disabled={savingEdit}
                                onClick={() => saveInlineEdit(false)}
                              >
                                <Save size={13} />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-success d-inline-flex align-items-center gap-1"
                                disabled={savingEdit}
                                onClick={() => saveInlineEdit(true)}
                              >
                                <CheckCircle size={13} />
                                <span>Save &amp; Verify</span>
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            {q.textEn && (
                              <QuestionStemText text={q.textEn} className="mb-1" />
                            )}
                            {q.textHi && <div className="mb-2 devanagari-text">{q.textHi}</div>}

                            <div className="row g-2 small mt-1">
                              {q.options.map((opt) => (
                                <div key={opt.id || opt.label} className="col-md-6">
                                  <span className="fw-semibold">({opt.label})</span>{' '}
                                  {opt.textEn || ''}
                                  {opt.textEn && opt.textHi ? ' / ' : ''}
                                  <span className="devanagari-text">{opt.textHi || ''}</span>
                                </div>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="col-lg-4">
            <div className="pyq-card p-3 mb-3">
              <h3 className="h6 fw-bold mb-3">PDF Paper &amp; Answer Key Generator</h3>
              <p className="small text-muted-pyq">
                Generates A4 PDFs with English &amp; Devanagari support. Question papers never expose answers.
              </p>

              <div className="d-grid gap-2 mb-3">
                <button
                  type="button"
                  disabled={bank.items.length === 0 || exporting !== null}
                  className="btn btn-primary btn-sm d-flex align-items-center justify-content-center gap-2"
                  onClick={() => handleExportPdf('paper')}
                >
                  <FileText size={15} />
                  <span>
                    {exporting === 'paper' ? 'Generating Paper...' : 'Generate Question Paper PDF'}
                  </span>
                </button>

                <div className="form-check my-1">
                  <input
                    id="includeUnverified"
                    type="checkbox"
                    className="form-check-input"
                    checked={includeUnverifiedInKey}
                    onChange={(e) => setIncludeUnverifiedInKey(e.target.checked)}
                  />
                  <label htmlFor="includeUnverified" className="form-check-label small">
                    Include unverified answers in key (clearly marked)
                  </label>
                </div>

                <button
                  type="button"
                  disabled={bank.items.length === 0 || exporting !== null}
                  className="btn btn-outline-primary btn-sm d-flex align-items-center justify-content-center gap-2"
                  onClick={() => handleExportPdf('key')}
                >
                  <KeyRound size={15} />
                  <span>
                    {exporting === 'key' ? 'Generating Answer Key...' : 'Generate Answer Key PDF'}
                  </span>
                </button>
              </div>

              {bank.exportedPdfs && bank.exportedPdfs.length > 0 && (
                <div className="border-top pt-2">
                  <div className="small fw-semibold mb-2">Generated Files</div>
                  <div className="d-flex flex-column gap-2">
                    {bank.exportedPdfs.map((pdf) => (
                      <a
                        key={pdf.id}
                        href={`${getApiUrl(`/export/${pdf.id}/download`)}${token ? `?token=${encodeURIComponent(token)}` : ''}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-light btn-sm border d-flex justify-content-between align-items-center text-start"
                      >
                        <span className="text-truncate small me-2">{pdf.title}</span>
                        <Download size={14} className="flex-shrink-0 text-primary" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="pyq-card p-3">
              <h3 className="h6 fw-bold mb-2">Public Library Submission</h3>
              <p className="small text-muted-pyq mb-2">
                Question banks are private by default. Submit for administrator review to publish to the Public Library.
              </p>
              <textarea
                rows={2}
                className="form-control form-control-sm mb-2"
                placeholder="Optional notes for admin reviewer..."
                value={submissionNotes}
                onChange={(e) => setSubmissionNotes(e.target.value)}
                disabled={bank.status === 'PENDING_APPROVAL' || bank.status === 'APPROVED'}
              />
              <button
                type="button"
                className="btn btn-outline-success btn-sm w-100 d-flex align-items-center justify-content-center gap-2"
                disabled={
                  bank.items.length === 0 ||
                  bank.status === 'PENDING_APPROVAL' ||
                  bank.status === 'APPROVED'
                }
                onClick={handleSubmitPublication}
              >
                <Send size={14} />
                <span>
                  {bank.status === 'APPROVED'
                    ? 'Published in Public Library'
                    : bank.status === 'PENDING_APPROVAL'
                      ? 'Pending Admin Approval'
                      : 'Submit for Approval'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
