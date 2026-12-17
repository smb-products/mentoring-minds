import { useEffect, useState } from 'react';
import { MARKUP_MAX_PAGES } from '@/lib/markup';

/**
 * pdf.js, loaded the first time a view with a PDF opens. The legacy build: the other one needs a newer Safari than
 * many iPads have. Its worker is bundled, so it comes from the app's own address. So do its decoders (for scans saved
 * as JBIG2 or JPEG 2000) and fonts: every install copies them to public/pdfjs/ (scripts/copy-pdfjs.mjs).
 */
let pdfjs = null;
async function loadPdfjs() {
  pdfjs ??= import('pdfjs-dist/legacy/build/pdf.mjs').then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/legacy/build/pdf.worker.min.mjs', import.meta.url).toString();
    return lib;
  });
  pdfjs.catch(() => (pdfjs = null)); // a dropped connection: the next try loads it again
  return pdfjs;
}

/** A signed-in read of /api/files/<id>, opened with pdf.js. `signal` stops it. */
async function openPdf(url, signal) {
  const [lib, data] = await Promise.all([
    loadPdfjs(),
    fetch(url, { signal }).then((r) => {
      if (!r.ok) throw new Error(`The file answered ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  signal.throwIfAborted();
  const task = lib.getDocument({
    data,
    isEvalSupported: false, // never run code a PDF's font brings along
    enableXfa: false,
    verbosity: 0,
    wasmUrl: '/pdfjs/wasm/',
    standardFontDataUrl: '/pdfjs/standard_fonts/',
  });
  signal.addEventListener('abort', () => task.destroy());
  return honest(await task.promise);
}

/**
 * pdf.js leaves out an image it can't decode and says nothing, so a scan would be a blank page. Here drawing that page
 * fails instead, and the view says so. pdf.js keeps such an image as null, with the page's own (`objs`) or, when pages
 * share it, with the document's (`commonObjs`).
 */
const honest = (doc) => ({
  numPages: doc.numPages,
  getPage: async (number) => {
    const page = await doc.getPage(number);
    const empty = (objs) => [...objs].filter(([, data]) => data === null).map(([id]) => id);
    const lost = async () => {
      if (empty(page.objs).length) return true;
      const shared = empty(page.commonObjs);
      return shared.length > 0 && (await page.getOperatorList()).argsArray.some((args) => shared.includes(args?.[0]));
    };
    return {
      getViewport: (options) => page.getViewport(options),
      render: (options) => {
        const task = page.render(options);
        const drawn = async () => {
          await task.promise;
          if (await lost()) throw new Error('An image on this page can’t be decoded');
        };
        return { promise: drawn(), cancel: () => task.cancel() };
      },
    };
  },
});

export const isPdf = (file) => file.mimeType === 'application/pdf';

/**
 * The pages to look at, in order: a photo is one, a PDF as many as it has (up to the limit she can mark).
 * files: [{ id, url, mimeType, filename }] → [{ key, file, number, pdf?, loading?, failed? }]. `key` is markKey().
 */
export function usePages(files) {
  const [pdfs, setPdfs] = useState({}); // file id → the pdf.js document, or 'failed'
  const wanted = files.filter(isPdf);
  const ids = wanted.map((f) => f.id).join(' ');

  useEffect(() => {
    const stop = new AbortController();
    const put = (id, value) => !stop.signal.aborted && setPdfs((all) => ({ ...all, [id]: value }));
    for (const f of wanted) openPdf(f.url, stop.signal).then((doc) => put(f.id, doc), () => put(f.id, 'failed'));
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  return files.flatMap((file) => {
    const pdf = isPdf(file) ? pdfs[file.id] : null;
    const base = { file, number: 1, key: markKey(file.id, 1) };
    if (!isPdf(file)) return [base];
    if (!pdf) return [{ ...base, loading: true }];
    if (pdf === 'failed') return [{ ...base, failed: true }];
    return Array.from({ length: Math.min(pdf.numPages, MARKUP_MAX_PAGES) }, (_, i) => ({ file, pdf, number: i + 1, key: markKey(file.id, i + 1) }));
  });
}

/** One handed-in page: a file and its page number. */
export const markKey = (fileId, page) => `${fileId}:${page}`;
