-- AlterTable
ALTER TABLE "Invite" ADD COLUMN     "linkHash" TEXT,
ADD COLUMN     "parentPhone" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Invite_linkHash_key" ON "Invite"("linkHash");
