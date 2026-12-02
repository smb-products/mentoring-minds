/**
 * The heading face (2026-12-01): page titles, big numbers, the landing and auth headlines and the app's wordmark are
 * set in Anime Ace 2.0, the client's pick, in its regular (light) weight only; everything else stays Inter.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(p, 'utf8');

describe('Anime Ace for headings, Inter for the rest', () => {
  it('ships one Anime Ace file (regular) with its license text; Bangers and Fraunces are gone', () => {
    expect(existsSync('src/fonts/anime-ace/animeace2_reg.ttf')).toBe(true);
    expect(read('src/fonts/anime-ace/font info.txt')).toMatch(/Nate Piekos/);
    expect(existsSync('src/fonts/anime-ace/animeace2_bld.ttf')).toBe(false); // light: no bold face
    const pkg = JSON.parse(read('package.json'));
    expect(pkg.dependencies['@fontsource/bangers']).toBeUndefined();
    expect(pkg.dependencies['@fontsource-variable/fraunces']).toBeUndefined();
    const layout = read('src/app/layout.tsx');
    expect(layout).not.toMatch(/bangers|fraunces/i);
    expect(layout.match(/import '@fontsource-variable\/inter';/g)).toHaveLength(1);
  });

  it('the heading token is Anime Ace, from a bundled relative url, never faked bold; the sans token stays Inter', () => {
    const css = read('src/app/globals.css');
    expect(css).toMatch(/--font-sans: "Inter Variable"/);
    expect(css).toMatch(/--font-serif: "Anime Ace"/);
    expect(css).toMatch(/@font-face \{\s*font-family: "Anime Ace";\s*src: url\("\.\.\/fonts\/anime-ace\/animeace2_reg\.ttf"\)/);
    expect(css).toMatch(/font-synthesis: none/);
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
