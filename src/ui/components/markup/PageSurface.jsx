import { useEffect, useRef, useState } from 'react';

/** The most pixels a page is drawn with: an iPad drops canvases much bigger than this. */
const MAX_PIXELS = 12_000_000;

/**
 * One page, filling its box: a photo, or a page of a PDF drawn by pdf.js at the screen's own sharpness.
 * `width` is the box's width on screen in px, zoom included. onSize(height ÷ width) and onFail() report back.
 */
export function PageSurface({ page, width, onSize, onFail }) {
  if (!page.pdf) {
    return (
      <img
        key={page.key}
        src={page.file.url}
        alt=""
        draggable={false}
        onLoad={(e) => onSize?.(e.currentTarget.naturalHeight / e.currentTarget.naturalWidth)}
        onError={onFail}
        className="pointer-events-none absolute inset-0 size-full select-none"
      />
    );
  }
  return <PdfPage key={page.key} page={page} width={width} onSize={onSize} onFail={onFail} />;
}

function PdfPage({ page, width, onSize, onFail }) {
  const box = useRef(null);
  const tell = useRef({});
  tell.current = { onSize, onFail };

  useEffect(() => {
    let task = null;
    let stopped = false;
    (async () => {
      const pdfPage = await page.pdf.getPage(page.number);
      if (stopped) return;
      const size = pdfPage.getViewport({ scale: 1 });
      tell.current.onSize?.(size.height / size.width);
      if (!width) return;
      const sharp = (width * (window.devicePixelRatio || 1)) / size.width;
      const viewport = pdfPage.getViewport({ scale: Math.min(sharp, Math.sqrt(MAX_PIXELS / (size.width * size.height))) });
      // A new canvas each time, put in when it's finished: the page never blinks while it's drawn again for a zoom.
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.className = 'absolute inset-0 size-full';
      task = pdfPage.render({ canvas, viewport });
      await task.promise;
      if (!stopped) box.current?.replaceChildren(canvas);
    })().catch(() => !stopped && tell.current.onFail?.());
    return () => {
      stopped = true;
      task?.cancel();
    };
  }, [page.pdf, page.number, width]);

  return <div ref={box} data-pdf-page className="pointer-events-none absolute inset-0" />;
}

/** A small picture of a page, drawn when it scrolls into view. */
export function PageThumb({ page, className }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  const [aspect, setAspect] = useState(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setSeen(true), { rootMargin: '200px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  const wide = aspect && aspect < 4 / 3;
  return (
    <span ref={ref} className={className}>
      {seen && !page.loading && !page.failed && (
        <span className="absolute left-1/2 top-1/2 block -translate-x-1/2 -translate-y-1/2 bg-white" style={aspect ? { aspectRatio: 1 / aspect, [wide ? 'width' : 'height']: '100%' } : { inset: 0, width: '100%', height: '100%' }}>
          <PageSurface page={page} width={60} onSize={setAspect} />
        </span>
      )}
    </span>
  );
}
