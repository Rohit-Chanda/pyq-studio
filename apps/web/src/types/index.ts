import type { AuthUser, QuestionDTO, QuestionOptionDTO, AnswerKeyDTO } from '@pyq-studio/shared';

export interface DashboardSummaryResponse {
  stats: {
    totalDocuments: number;
    totalQuestions: number;
    totalQuestionBanks: number;
    activeJobsCount: number;
  };
  recentDocuments: Array<{
    id: string;
    originalFilename: string;
    fileSizeBytes: number;
    pageCount: number;
    status: string;
    createdAt: string;
  }>;
  recentJobs: Array<{
    id: string;
    jobType: string;
    status: string;
    progressPercent: number;
    currentStep: string | null;
    createdAt: string;
    document?: { originalFilename: string } | null;
  }>;
  recentGeneratedPdfs: Array<{
    id: string;
    exportType: string;
    title: string;
    fileSizeBytes: number;
    createdAt: string;
    questionBank?: { id: string; title: string } | null;
  }>;
}

export interface SubjectChapter {
  id: string;
  subjectId: string;
  name: string;
  slug: string;
  orderIndex: number;
}

export interface SubjectItem {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  chapters: SubjectChapter[];
}

export interface ProcessingJobItem {
  id: string;
  documentId: string | null;
  jobType: string;
  status: string;
  progressPercent: number;
  currentStep: string | null;
  detectedPagesJson?: Array<{
    pageNumber: number;
    reason: string;
    matchedHeading?: string | null;
    confidence: number;
  }> | null;
  errorLog: string | null;
  createdAt: string;
  completedAt: string | null;
  document?: { id: string; originalFilename: string; pageCount: number } | null;
}

export interface DocumentItem {
  id: string;
  userId: string;
  originalFilename: string;
  storedFilename: string;
  fileSizeBytes: number;
  pageCount: number;
  status: string;
  errorMessage: string | null;
  createdAt: string;
  user?: { id: string; name: string; email: string };
  processingJobs?: ProcessingJobItem[];
  _count?: { questions: number };
  reviewSummary?: {
    total: number;
    verified: number;
    unverified: number;
    rejected: number;
    status: 'NO_QUESTIONS' | 'NOT_REVIEWED' | 'PARTIAL' | 'REVIEWED';
  };
}

export interface QuestionWithRelations extends QuestionDTO {
  subject?: { id: string; name: string } | null;
  chapter?: { id: string; name: string } | null;
  document?: { id: string; originalFilename: string; pageCount?: number } | null;
}

export interface QuestionBankSummary {
  id: string;
  userId: string;
  subjectId: string | null;
  chapterId: string | null;
  title: string;
  description: string | null;
  isPublic: boolean;
  status: string;
  createdAt: string;
  updatedAt: string;
  user?: { id?: string; name: string };
  subject?: { id: string; name: string } | null;
  chapter?: { id: string; name: string } | null;
  _count?: { items: number };
  exportedPdfs?: Array<{
    id: string;
    exportType: string;
    title: string;
    fileSizeBytes: number;
    createdAt: string;
  }>;
}

export type { AuthUser, QuestionDTO, QuestionOptionDTO, AnswerKeyDTO };
