/**
 * Fraunces headings (Javaris, 2026-12-01, "Option 3: Fraunces"): page titles, big numbers, the landing and auth
 * headlines and the app's wordmark are set in Fraunces; everything else stays Inter. Self-hosted, like Inter.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');

describe('Fraunces for headings, Inter for the rest', () => {
  it('is self-hosted from @fontsource-variable/fraunces and imported once, next to Inter', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.dependencies['@fontsource-variable/fraunces']).toBeTruthy();
    const layout = read('src/app/layout.tsx');
    expect(layout.match(/import '@fontsource-variable\/fraunces';/g)).toHaveLength(1);
    expect(layout.match(/import '@fontsource-variable\/inter';/g)).toHaveLength(1);
  });

  it('the serif token is Fraunces, the sans token stays Inter, and the heading tokens use the serif', () => {
    const css = read('src/app/globals.css');
    expect(css).toMatch(/--font-sans: "Inter Variable"/);
    expect(css).toMatch(/--font-serif: "Fraunces Variable"/);
    expect(css).toMatch(/\.text-page, \.text-figure, \.text-display, \.text-headline, \.text-price \{ font-family: var\(--font-serif\); \}/);
  });

  it('the wordmark, the auth headline and the next session’s time are Fraunces; the answer keypad stays Inter', () => {
    expect(read('src/ui/components/shell/Rail.jsx')).toMatch(/font-serif text-heading[^"]*">\s*Mentoring Minds/);
    expect(read('src/ui/components/shell/PhoneNav.jsx')).toMatch(/font-serif text-heading text-foreground">Mentoring Minds/);
    expect(read('src/ui/components/brand/Logo.jsx')).toMatch(/font-serif text-title/);
    expect(read('src/components/auth/AuthScreen.tsx')).toMatch(/<h1 className="[^"]*font-serif/);
    expect(read('src/ui/pages/parent/HomePage.jsx')).toMatch(/font-serif text-title">\s*\{isToday/);
    expect(read('src/ui/components/learning/AnswerSheet.jsx').match(/font-sans text-figure/g)).toHaveLength(3);
  });
});
