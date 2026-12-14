export type UserRole = 'ADMIN' | 'REGISTERED_USER' | 'PUBLIC_VISITOR';

export type DocumentStatus =
  | 'UPLOADED'
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED';

export type JobType = 'EXTRACT_PYQ' | 'GENERATE_PAPER' | 'GENERATE_ANSWER_KEY';

export type JobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export type QuestionType = 'MCQ_SINGLE' | 'MCQ_MULTI' | 'NUMERICAL' | 'SUBJECTIVE';

export type QuestionCategory = 'PYQ' | 'PRACTICE';

export type ExtractionMode = 'pyq_only' | 'pyq_and_practice' | 'all_mcqs';

export type VerificationStatus = 'UNVERIFIED' | 'VERIFIED' | 'REJECTED';

export type BankVisibilityStatus =
  | 'PRIVATE'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED';

export type PublicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type PracticeMode = 'TEST' | 'REVIEW';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'ADMIN' | 'REGISTERED_USER';
  isActive: boolean;
  createdAt: string;
}

export interface ApiErrorResponse {
  error: string;
  details?: unknown;
}

export interface QuestionOptionDTO {
  id?: string;
  label: string;
  textEn?: string | null;
  textHi?: string | null;
  orderIndex: number;
}

export interface AnswerKeyDTO {
  id?: string;
  correctOptionLabels?: string | null;
  correctAnswerTextEn?: string | null;
  correctAnswerTextHi?: string | null;
  explanationEn?: string | null;
  explanationHi?: string | null;
  isVerified: boolean;
  verifiedAt?: string | null;
}

export interface QuestionDTO {
  id: string;
  userId: string;
  documentId?: string | null;
  subjectId?: string | null;
  chapterId?: string | null;
  questionNumber?: string | null;
  questionType: QuestionType;
  questionCategory?: QuestionCategory;
  sourceSection?: string | null;
  textEn?: string | null;
  textHi?: string | null;
  examName?: string | null;
  examDate?: string | null;
  examYear?: number | null;
  examShift?: string | null;
  sourcePageNumber?: number | null;
  sourcePageEnd?: number | null;
  sourceImageKey?: string | null;
  diagramImageKey?: string | null;
  rawExtractedText?: string | null;
  extractionConfidence: number;
  needsReview: boolean;
  extractionNotes?: string | null;
  verificationStatus: VerificationStatus;
  options: QuestionOptionDTO[];
  answerKey?: AnswerKeyDTO | null;
  createdAt: string;
  updatedAt: string;
}

export const PYQ_HEADING_PATTERNS = [
  'previous year questions',
  'previous years questions',
  'previous years question',
  'previous year question',
  'previous questions',
  'pyq',
  'pyqs',
] as const;

export const ALLOWED_PDF_MIME_TYPES = ['application/pdf'] as const;
export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
