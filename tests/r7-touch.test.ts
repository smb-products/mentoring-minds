/**
 * R7 (P-ui T1, T3, T6, T7): touch and tablet. kids.css is plain CSS (Tailwind's hover: variant already sits under
 * @media (hover: hover)), so its hover rules are checked here: on a phone or tablet a tapped button, card or chip
 * mustn't stay raised or wiggle. tests/e2e/r7-touch.spec.ts checks the rest in a browser.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');

type Rule = { selector: string; at: string[] };

/** Every style rule in a stylesheet, with the at-rule preludes it sits inside (outermost first). */
function rules(css: string): Rule[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const stack: string[] = [];
  let buf = '';
  for (const ch of src) {
    if (ch === '{') {
      const prelude = buf.trim();
      buf = '';
      stack.push(prelude);
      if (!prelude.startsWith('@')) out.push({ selector: prelude, at: stack.slice(0, -1) });
    } else if (ch === '}') {
      stack.pop();
      buf = '';
    } else if (ch === ';') {
      buf = '';
    } else buf += ch;
  }
  return out;
}

const underHover = (at: string[]) => at.some((a) => /^@media\b/.test(a) && /\(\s*hover\s*:\s*hover\s*\)/.test(a));

describe('kids.css: hover only where there is a mouse (T1)', () => {
  const all = rules(read('src/app/kids.css'));
  const hover = all.filter((r) => r.selector.includes(':hover'));

  it('finds the hover rules (the parser works)', () => {
    expect(hover.length).toBeGreaterThan(10);
    for (const name of ['.kid-btn:hover', '.kid-iconbtn:hover', 'button.kid-lift:hover', '.kid-chip:hover', '.kid-btn:hover svg']) {
      expect(hover.some((r) => r.selector.includes(name)), name).toBe(true);
    }
    // The parser tells a wrapped rule from a bare one.
    expect(underHover(rules('@media (hover: hover) { a:hover { x: y } }')[0].at)).toBe(true);
    expect(underHover(rules('@media (prefers-reduced-motion: reduce) { a:hover { x: y } }')[0].at)).toBe(false);
  });

  it('has no :hover selector outside an @media (hover: hover) block', () => {
    const bare = hover.filter((r) => !underHover(r.at)).map((r) => r.selector);
    expect(bare).toEqual([]);
  });

  it('keeps the press (:active) for touch: no :active rule is behind (hover: hover)', () => {
    const active = all.filter((r) => r.selector.includes(':active'));
    for (const name of ['.kid-btn:active', '.kid-iconbtn:active', 'button.kid-lift:active', '.kid-chip:active']) {
      const rule = active.find((r) => r.selector.includes(name));
      expect(rule, name).toBeTruthy();
      expect(underHover(rule!.at), name).toBe(false);
    }
  });
});

describe('44px by touch (T3), no scroll chaining (T6), 768 is always tablet (T7)', () => {
  // 44px, not h-11: the root is 15px (globals.css), so h-11 would be 41.25px.
  it('Button xs and sm get 44px by touch (pointer-coarse), IconButton 44×44', () => {
    const src = read('src/ui/components/ui/Button.jsx');
    expect(src).toMatch(/xs: '[^']*\bpointer-coarse:h-\[44px\]/);
    expect(src).toMatch(/sm: '[^']*\bpointer-coarse:h-\[44px\]/);
    expect(src).toMatch(/size === 'sm' \? '[^']*pointer-coarse:size-\[44px\]' : '[^']*pointer-coarse:size-\[44px\]'/);
  });

  it('the alerts list and all three of the answer sheet’s scroll areas are overscroll-contain', () => {
    const scrollers = (p: string) => [...read(p).matchAll(/className="([^"]*\boverflow-y-auto\b[^"]*)"/g)].map((m) => m[1]);
    const alerts = scrollers('src/ui/components/shell/NotificationsPanel.jsx');
    const sheet = scrollers('src/ui/components/learning/AnswerSheet.jsx');
    expect(alerts).toHaveLength(1);
    expect(sheet).toHaveLength(3);
    for (const c of [...alerts, ...sheet]) expect(c).toMatch(/\boverscroll-contain\b/);
  });

  it('useLayoutMode measures a width a scrollbar doesn’t narrow (not the content box)', () => {
    const src = read('src/ui/lib/useLayoutMode.js').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(src).not.toMatch(/contentRect/);
    expect(src).toMatch(/borderBoxSize|offsetWidth/);
  });
});
