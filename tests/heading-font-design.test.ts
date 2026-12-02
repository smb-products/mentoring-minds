/**
 * The heading face (2026-12-01): page titles, big numbers, the landing and auth headlines and the app's wordmark are
 * set in Comic Neue Bold (SIL OFL), the free stand-in for the client's Anime Ace look; everything else stays Inter.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');

describe('Comic Neue for headings, Inter for the rest', () => {
  it('is self-hosted from @fontsource/comic-neue (bold) and imported once, next to Inter; Fraunces is gone', () => {
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.dependencies['@fontsource/comic-neue']).toBeTruthy();
    expect(pkg.dependencies['@fontsource-variable/fraunces']).toBeUndefined();
    const layout = read('src/app/layout.tsx');
    expect(layout.match(/import '@fontsource\/comic-neue\/700\.css';/g)).toHaveLength(1);
    expect(layout).not.toMatch(/fraunces/);
    expect(layout.match(/import '@fontsource-variable\/inter';/g)).toHaveLength(1);
  });

  it('the heading token is Comic Neue (never faked bold), the sans token stays Inter, and the heading tokens use the serif', () => {
    const css = read('src/app/globals.css');
    expect(css).toMatch(/--font-sans: "Inter Variable"/);
    expect(css).toMatch(/--font-serif: "Comic Neue"/);
    expect(css).toMatch(/font-synthesis: none; text-transform: uppercase;/); // capitals, like Anime Ace
    expect(css).not.toMatch(/animeace|@font-face[^}]*Anime Ace/i); // Anime Ace's free license excludes commercial use
    expect(css).toMatch(/\.text-page, \.text-figure, \.text-display, \.text-headline, \.text-price \{ font-family: var\(--font-serif\); \}/);
  });

  it('the wordmark, the auth headline and the next session’s time are the heading face; the answer keypad stays Inter', () => {
    expect(read('src/ui/components/shell/Rail.jsx')).toMatch(/font-serif text-heading[^"]*">\s*Mentoring Minds/);
    expect(read('src/ui/components/shell/PhoneNav.jsx')).toMatch(/font-serif text-heading text-foreground">Mentoring Minds/);
    expect(read('src/ui/components/brand/Logo.jsx')).toMatch(/font-serif text-title/);
    expect(read('src/components/auth/AuthScreen.tsx')).toMatch(/<h1 className="[^"]*font-serif/);
    expect(read('src/ui/pages/parent/HomePage.jsx')).toMatch(/font-serif text-title">\s*\{isToday/);
    expect(read('src/ui/components/learning/AnswerSheet.jsx').match(/font-sans text-figure/g)).toHaveLength(3);
  });
});
