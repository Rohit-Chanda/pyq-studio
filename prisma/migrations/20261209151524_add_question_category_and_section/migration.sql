-- CreateEnum
CREATE TYPE "QuestionCategory" AS ENUM ('PYQ', 'PRACTICE');

-- AlterTable
ALTER TABLE "Question" ADD COLUMN     "questionCategory" "QuestionCategory" NOT NULL DEFAULT 'PYQ',
ADD COLUMN     "sourceSection" TEXT;

-- CreateIndex
CREATE INDEX "Question_questionCategory_idx" ON "Question"("questionCategory");
