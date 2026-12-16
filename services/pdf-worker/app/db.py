import json
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import psycopg
from psycopg.rows import dict_row

from app.config import WorkerConfig


@contextmanager
def get_conn():
    conn = psycopg.connect(WorkerConfig.DATABASE_URL, row_factory=dict_row)
    try:
        yield conn
    finally:
        conn.close()


def claim_next_queued_job() -> Optional[Dict[str, Any]]:
    """
    Atomically claim the oldest QUEUED ProcessingJob using FOR UPDATE SKIP LOCKED
    so multiple workers never pick the same job.
    """
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT *
                FROM "ProcessingJob"
                WHERE status = 'QUEUED'
                ORDER BY "createdAt" ASC
                LIMIT 1
                FOR UPDATE SKIP LOCKED
                """
            )
            job = cur.fetchone()
            if not job:
                conn.rollback()
                return None

            now = datetime.now(timezone.utc)
            cur.execute(
                """
                UPDATE "ProcessingJob"
                SET status = 'PROCESSING',
                    "startedAt" = %s,
                    "updatedAt" = %s,
                    "progressPercent" = 5,
                    "currentStep" = 'Starting worker job'
                WHERE id = %s
                """,
                (now, now, job["id"]),
            )
            if job.get("documentId"):
                cur.execute(
                    """
                    UPDATE "Document"
                    SET status = 'PROCESSING', "updatedAt" = %s
                    WHERE id = %s
                    """,
                    (now, job["documentId"]),
                )
            conn.commit()
            return dict(job)


def update_job_progress(
    job_id: str,
    progress_percent: int,
    current_step: str,
    detected_pages: Optional[List[Dict[str, Any]]] = None,
):
    now = datetime.now(timezone.utc)
    with get_conn() as conn:
        with conn.cursor() as cur:
            if detected_pages is not None:
                cur.execute(
                    """
                    UPDATE "ProcessingJob"
                    SET "progressPercent" = %s,
                        "currentStep" = %s,
                        "detectedPagesJson" = %s::jsonb,
                        "updatedAt" = %s
                    WHERE id = %s
                    """,
                    (progress_percent, current_step, json.dumps(detected_pages), now, job_id),
                )
            else:
                cur.execute(
                    """
                    UPDATE "ProcessingJob"
                    SET "progressPercent" = %s,
                        "currentStep" = %s,
                        "updatedAt" = %s
                    WHERE id = %s
                    """,
                    (progress_percent, current_step, now, job_id),
                )
        conn.commit()


def complete_job(
    job_id: str,
    document_id: Optional[str],
    page_count: Optional[int] = None,
    detected_pages: Optional[List[Dict[str, Any]]] = None,
    current_step: str = "Completed",
):
    now = datetime.now(timezone.utc)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE "ProcessingJob"
                SET status = 'COMPLETED',
                    "progressPercent" = 100,
                    "currentStep" = %s,
                    "detectedPagesJson" = COALESCE(%s::jsonb, "detectedPagesJson"),
                    "completedAt" = %s,
                    "updatedAt" = %s
                WHERE id = %s
                """,
                (
                    current_step,
                    json.dumps(detected_pages) if detected_pages is not None else None,
                    now,
                    now,
                    job_id,
                ),
            )
            if document_id:
                cur.execute(
                    """
                    UPDATE "Document"
                    SET status = 'COMPLETED',
                        "pageCount" = COALESCE(%s, "pageCount"),
                        "errorMessage" = NULL,
                        "updatedAt" = %s
                    WHERE id = %s
                    """,
                    (page_count, now, document_id),
                )
        conn.commit()


def fail_job(job_id: str, document_id: Optional[str], error_log: str):
    now = datetime.now(timezone.utc)
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE "ProcessingJob"
                SET status = 'FAILED',
                    "currentStep" = 'Failed',
                    "errorLog" = %s,
                    "completedAt" = %s,
                    "updatedAt" = %s
                WHERE id = %s
                """,
                (error_log[:4000], now, now, job_id),
            )
            if document_id:
                cur.execute(
                    """
                    UPDATE "Document"
                    SET status = 'FAILED',
                        "errorMessage" = %s,
                        "updatedAt" = %s
                    WHERE id = %s
                    """,
                    (error_log[:1000], now, document_id),
                )
        conn.commit()


def get_document_by_id(document_id: str) -> Optional[Dict[str, Any]]:
    with get_conn() as conn:
        with conn.cursor() as cur:
            cur.execute('SELECT * FROM "Document" WHERE id = %s', (document_id,))
            row = cur.fetchone()
            return dict(row) if row else None


def save_extracted_questions(
    user_id: str,
    document_id: str,
    questions: List[Dict[str, Any]],
    subject_id: Optional[str] = None,
    chapter_id: Optional[str] = None,
) -> int:
    now = datetime.now(timezone.utc)
    inserted = 0
    with get_conn() as conn:
        with conn.cursor() as cur:
            # Replace previous unverified, unbanked questions from this same document on re-extraction
            cur.execute(
                """
                DELETE FROM "Question"
                WHERE "documentId" = %s
                  AND "verificationStatus" = 'UNVERIFIED'::"VerificationStatus"
                  AND id NOT IN (SELECT "questionId" FROM "QuestionBankItem")
                """,
                (document_id,),
            )
            # Fetch hashes of questions already verified or saved in banks for this document/user
            # so re-extraction skips creating duplicate unverified copies
            cur.execute(
                """
                SELECT "contentHash"
                FROM "Question"
                WHERE "userId" = %s
                  AND "contentHash" IS NOT NULL
                  AND (
                    "verificationStatus" <> 'UNVERIFIED'::"VerificationStatus"
                    OR id IN (SELECT "questionId" FROM "QuestionBankItem")
                  )
                """,
                (user_id,),
            )
            protected_hashes = {row["contentHash"] for row in cur.fetchall() if row.get("contentHash")}

            for idx, q in enumerate(questions):
                if q.get("content_hash") and q["content_hash"] in protected_hashes:
                    continue
                q_id = str(uuid.uuid4())
                q_time = now + timedelta(milliseconds=idx * 10)
                q_num = q.get("question_number") or str(idx + 1)
                cur.execute(
                    """
                    INSERT INTO "Question" (
                        id, "userId", "documentId", "subjectId", "chapterId",
                        "questionNumber", "questionType", "questionCategory", "sourceSection",
                        "textEn", "textHi",
                        "examName", "examDate", "examYear", "examShift",
                        "sourcePageNumber", "sourcePageEnd", "sourceImageKey", "diagramImageKey",
                        "rawExtractedText", "extractionConfidence", "needsReview",
                        "extractionNotes", "verificationStatus", "contentHash",
                        "createdAt", "updatedAt"
                    ) VALUES (
                        %s, %s, %s, %s, %s,
                        %s, %s::"QuestionType", %s::"QuestionCategory", %s,
                        %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, 'UNVERIFIED'::"VerificationStatus", %s,
                        %s, %s
                    )
                    """,
                    (
                        q_id,
                        user_id,
                        document_id,
                        subject_id,
                        chapter_id,
                        q_num,
                        q.get("question_type", "MCQ_SINGLE"),
                        q.get("question_category", "PYQ"),
                        q.get("source_section"),
                        q.get("text_en"),
                        q.get("text_hi"),
                        q.get("exam_name"),
                        q.get("exam_date"),
                        q.get("exam_year"),
                        q.get("exam_shift"),
                        q.get("source_page_number"),
                        q.get("source_page_end"),
                        q.get("source_image_key"),
                        q.get("diagram_image_key"),
                        q.get("raw_extracted_text"),
                        q.get("extraction_confidence", 0.8),
                        bool(q.get("needs_review", False)),
                        q.get("extraction_notes"),
                        q.get("content_hash"),
                        q_time,
                        q_time,
                    ),
                )

                for opt in q.get("options", []):
                    cur.execute(
                        """
                        INSERT INTO "QuestionOption" (
                            id, "questionId", label, "textEn", "textHi", "orderIndex", "createdAt", "updatedAt"
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT ("questionId", label) DO NOTHING
                        """,
                        (
                            str(uuid.uuid4()),
                            q_id,
                            opt["label"],
                            opt.get("text_en"),
                            opt.get("text_hi"),
                            opt.get("order_index", 0),
                            q_time,
                            q_time,
                        ),
                    )
                inserted += 1
        conn.commit()
    return inserted
