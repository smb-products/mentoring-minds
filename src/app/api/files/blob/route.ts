import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { openedAccountId } from '@/lib/acting';
import { authorizeBlobUpload } from '@/lib/blob-upload';
import { requireAnyone } from '@/lib/guards';
import { ApiError } from '@/lib/result';

/**
 * POST /api/files/blob — Vercel Blob client uploads. The browser asks here for a
 * one-file upload token (lib/blob-upload.ts decides), then sends the bytes straight
 * to the private store. Blob also calls this route when an upload completes; nothing
 * is saved then — content.finishUpload checks the file's size and real type.
 */
export async function POST(request: Request) {
  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return Response.json({ error: 'Bad request' }, { status: 400 });
  }
  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        // Someone who must choose a new password first (S21) gets no token, with the guard's message (S25).
        // Signed out falls through to authorizeBlobUpload's "Please sign in."
        const user = await requireAnyone().catch((e: unknown) => {
          if (e instanceof ApiError && e.code === 'UNAUTHENTICATED') return null;
          throw e;
        });
        // Vienne in a family's account (lib/acting.ts): the upload was reserved as theirs.
        return authorizeBlobUpload(user?.id, pathname, clientPayload, await openedAccountId(user));
      },
      onUploadCompleted: async () => {
        // Intentionally empty: finishUpload is the checkpoint (it also works locally,
        // where Blob can't call back).
      },
    });
    return Response.json(result);
  } catch (e) {
    // 400: Blob doesn't retry. The message is shown to the person uploading.
    return Response.json({ error: (e as Error).message }, { status: 400 });
  }
}
