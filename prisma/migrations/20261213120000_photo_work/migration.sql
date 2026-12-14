-- Homework from a photo (S45): pages Vienne photographed, and practice worksheets the family hands in.
-- Additive only: every existing assignment keeps pages [] and needsHandIn false.
ALTER TYPE "AssignmentKind" ADD VALUE 'PHOTO';

ALTER TABLE "Assignment" ADD COLUMN "pages" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "Assignment" ADD COLUMN "needsHandIn" BOOLEAN NOT NULL DEFAULT false;
