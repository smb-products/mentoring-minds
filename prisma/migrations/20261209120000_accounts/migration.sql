-- Accounts Mrs. Elliott makes: a username to sign in with (an email becomes optional), and a sign-in for a child.
ALTER TYPE "Role" ADD VALUE 'STUDENT';

ALTER TABLE "User" ADD COLUMN "username" TEXT;
ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

ALTER TABLE "Student" ADD COLUMN "loginId" TEXT;
CREATE UNIQUE INDEX "Student_loginId_key" ON "Student"("loginId");
ALTER TABLE "Student" ADD CONSTRAINT "Student_loginId_fkey" FOREIGN KEY ("loginId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
