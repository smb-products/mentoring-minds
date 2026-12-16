-- Vienne's marks on a handed-in page (S53), kept apart from the child's photo or file.
-- Additive only: one new table. Nothing existing changes.
CREATE TABLE "PhotoMarkup" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "fileId" TEXT NOT NULL,
    "page" INTEGER NOT NULL DEFAULT 1,
    "marks" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhotoMarkup_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PhotoMarkup_submissionId_fileId_page_key" ON "PhotoMarkup"("submissionId", "fileId", "page");

ALTER TABLE "PhotoMarkup" ADD CONSTRAINT "PhotoMarkup_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PhotoMarkup" ADD CONSTRAINT "PhotoMarkup_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "FileAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
