import { useEffect, useRef, useState } from 'react';

/** Layout breakpoints (px) measured on the app container, not the window. */
export const BREAKPOINTS = { tablet: 768, desktop: 1024 };

const modeFor = (width) =>
  width < BREAKPOINTS.tablet ? 'phone' : width < BREAKPOINTS.desktop ? 'tablet' : 'desktop';

/** The zoom the element is drawn at: the text size (globals.css, .app-root[data-text]) zooms the whole app. */
function zoomOf(el) {
  if (typeof el.currentCSSZoom === 'number') return el.currentCSSZoom;
  let zoom = 1;
  for (let node = el; node; node = node.parentElement) zoom *= Number.parseFloat(getComputedStyle(node).zoom) || 1;
  return zoom;
}

/**
 * The container's width on screen: its border box, which a scrollbar inside it doesn't narrow (the content box
 * does), times its zoom, so the Large and Largest text sizes don't turn a 768px tablet into a phone (R7, P-ui T7).
 */
function widthOf(el, entry) {
  const box = entry?.borderBoxSize?.[0]?.inlineSize ?? el.offsetWidth;
  // Rounded: 768 / 1.125 * 1.125 can come back a hair under 768.
  return Math.round(box * zoomOf(el));
}

/**
 * Returns [ref, mode] where mode is 'phone' | 'tablet' | 'desktop'.
 * Measuring the container (instead of the window) lets the prototype preview
 * phone/tablet frames on a desktop screen. It works the same in Next.js.
 */
export function useLayoutMode() {
  const ref = useRef(null);
  const [mode, setMode] = useState(() =>
    typeof window === 'undefined' ? 'desktop' : modeFor(window.innerWidth),
  );

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const observer = new ResizeObserver(([entry]) => setMode(modeFor(widthOf(el, entry))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return [ref, mode];
}
