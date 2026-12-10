'use client';

import { useEffect, useRef, useState } from 'react';
import { BADGE_SRC, GEARS } from './Badge';
import { Brainy } from './Brainy';

/**
 * The opening (docs/DESIGN.md → Kids look): numbers rush at the screen, collapse and burst into the logo, which then
 * flies to the logo on the page ([data-opening-land]) while the page opens around it. A tap or any key skips it.
 * opening-script.ts decides if it plays. It is decoration over a page that is already there, so screen readers and
 * the keyboard go straight to the page.
 */
const GLYPHS = ['+', '−', '×', '÷', '=', '★', '½', '3', '7', '9', '2', '5'];
const COLORS = ['#ffffff', '#ffcf3f', '#8fc1ff', '#7ff0b8', '#ff9fc4'];
const FALLBACK = 'cubic-bezier(.3,1.5,.5,1)';

type Bit = { a: number; r: number; z: number; s: number; w: number; x: number; y: number; q: number };

function sprites() {
  return GLYPHS.flatMap((glyph) =>
    COLORS.map((color) => {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const q = c.getContext('2d')!;
      q.font = '700 100px "Comic Neue", sans-serif';
      q.textAlign = 'center';
      q.textBaseline = 'middle';
      q.fillStyle = color;
      q.fillText(glyph, 64, 68);
      return c;
    }),
  );
}

/** Draws the numbers: they rush outward until `rush`, fall into the middle until `burst`, then explode. Returns stop(). */
function numbers(canvas: HTMLCanvasElement, rush: number, burst: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const dp = Math.min(2, devicePixelRatio || 1);
  const W = (canvas.width = innerWidth * dp);
  const H = (canvas.height = innerHeight * dp);
  const R = Math.hypot(W, H) / 2;
  const pics = sprites();
  const bits: Bit[] = Array.from({ length: innerWidth < 700 ? 90 : 160 }, (_, i) => ({
    a: Math.random() * 6.283, r: 0.12 + Math.random() * 0.88, z: 0.12 + Math.random() * 0.9, s: i % pics.length, w: Math.random() * 4 - 2, x: 0, y: 0, q: 30 * dp,
  }));
  let confetti: { x: number; y: number; vx: number; vy: number; s: number; z: number; w: number }[] = [];
  const start = performance.now();
  let last = start;
  let frame = 0;
  const put = (s: number, x: number, y: number, size: number, turn: number, alpha: number) => {
    if (size < 1 || alpha <= 0) return;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.setTransform(Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), x, y);
    ctx.drawImage(pics[s], -size / 2, -size / 2, size, size);
  };
  const draw = (now: number) => {
    const t = now - start;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (t < rush) {
      const speed = 0.12 + 1.5 * (t / rush) ** 2;
      for (const p of bits) {
        p.z -= speed * dt;
        if (p.z < 0.06) { p.z = 1; p.a = Math.random() * 6.283; }
        p.x = (Math.cos(p.a) * p.r * R * 0.42) / p.z;
        p.y = (Math.sin(p.a) * p.r * R * 0.42) / p.z;
        p.q = Math.min(190 * dp, (30 * dp) / p.z);
        put(p.s, W / 2 + p.x, H / 2 + p.y, p.q, (p.w * t) / 900, (1.05 - p.z) * 1.7 * Math.min(1, t / 300));
      }
    } else if (t < burst) {
      const e = ((t - rush) / (burst - rush)) ** 3;
      const c = Math.cos(e * 5);
      const s = Math.sin(e * 5);
      for (const p of bits) {
        const reach = Math.min(1, (R * 1.05) / (Math.hypot(p.x, p.y) || 1));
        const x = p.x * reach * (1 - e);
        const y = p.y * reach * (1 - e);
        put(p.s, W / 2 + x * c - y * s, H / 2 + x * s + y * c, p.q * (1 - e * 0.8), (p.w * t) / 500, 1);
      }
    } else {
      if (!confetti.length)
        confetti = bits.slice(0, 130).map((p) => {
          const v = (0.35 + Math.random() * 1.25) * R;
          return { x: 0, y: 0, vx: Math.cos(p.a) * v, vy: Math.sin(p.a) * v - 0.35 * R, s: p.s, z: (20 + Math.random() * 44) * dp, w: p.w * 3 };
        });
      const k = (t - burst) / 1000;
      if (k < 0.45) {
        ctx.globalAlpha = (1 - k / 0.45) * 0.9;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(W / 2, H / 2, R * Math.min(1, k * 4), 0, 6.3);
        ctx.fill();
      }
      for (const [delay, color] of [[0, '#fff'], [0.14, '#ffcf3f']] as const) {
        const q = (k - delay) / 0.8;
        if (q > 0 && q < 1) {
          ctx.globalAlpha = 1 - q;
          ctx.strokeStyle = color;
          ctx.lineWidth = 26 * dp * (1 - q);
          ctx.beginPath();
          ctx.arc(W / 2, H / 2, R * q, 0, 6.3);
          ctx.stroke();
        }
      }
      for (const p of confetti) {
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + R * 0.75 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        put(p.s, W / 2 + p.x, H / 2 + p.y, p.z, p.w * k, 1.6 - k * 0.75);
      }
    }
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return () => cancelAnimationFrame(frame);
}

export function Opening() {
  const [play, setPlay] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => setPlay(Boolean(document.documentElement.dataset.opening)), []);

  useEffect(() => {
    const el = root.current;
    const page = document.documentElement;
    if (!play || !el) return undefined;
    const short = page.dataset.opening === 'short';
    const find = (q: string) => el.querySelector<HTMLElement>(q)!;
    const badge = find('[data-badge]');
    const veil = find('[data-veil]');
    const peek = find('[data-peek]');
    const running: Animation[] = [];
    const timers: number[] = [];
    let land: HTMLElement | undefined;
    const spring = CSS.supports('transition-timing-function', 'linear(0, 1)') ? getComputedStyle(page).getPropertyValue('--spring').trim() || FALLBACK : FALLBACK;
    const move = (node: Element, frames: Keyframe[], options: KeyframeAnimationOptions) => {
      const a = node.animate(frames, { fill: 'both', ...options });
      running.push(a);
    };
    const at = (ms: number, run: () => void) => timers.push(window.setTimeout(run, ms));
    const finish = () => {
      delete page.dataset.opening;
      if (land) land.style.visibility = '';
      setPlay(false);
    };

    // Short: no rush of numbers, just the burst and the logo.
    const rush = short ? 0 : 1450;
    const burst = short ? 60 : 2050;
    const leave = short ? 780 : burst + 2100;
    const fly = short ? 520 : 850;
    const stopNumbers = numbers(find('canvas') as unknown as HTMLCanvasElement, rush, burst);

    move(badge, [{ transform: 'scale(0) rotate(-60deg)' }, { transform: 'none' }], { duration: short ? 600 : 850, delay: burst, easing: spring });
    el.querySelectorAll('[data-gear]').forEach((g, i) =>
      move(g, [{ rotate: '0deg' }, { rotate: `${i ? -540 : 540}deg` }], { duration: short ? 900 : 2000, delay: burst + 200, easing: 'cubic-bezier(.3,0,.2,1)' }),
    );
    move(find('[data-shine]'), [{ translate: '-100%' }, { translate: '100%' }], { duration: 700, delay: burst + (short ? 300 : 1150) });
    if (short) peek.style.visibility = 'hidden';
    else move(peek, [{ transform: 'translateY(95%) scale(.6)', opacity: 0 }, { opacity: 1, offset: 0.1 }, { transform: 'none', opacity: 1 }], { duration: 800, delay: burst + 900, easing: spring });
    for (const d of short ? [burst] : [burst, burst + 370])
      move(find('[data-stage]'), [{ translate: '0 0' }, { translate: '-7px 5px' }, { translate: '6px -4px' }, { translate: '-3px 2px' }, { translate: '0 0' }], { duration: 260, delay: d, fill: 'none' });

    at(leave, () => {
      // The cover in kids.css goes first: from here the veil opens on the page itself.
      page.dataset.opening = 'leaving';
      land = [...document.querySelectorAll<HTMLElement>('[data-opening-land]')].find((n) => n.offsetWidth > 0);
      const from = badge.getBoundingClientRect();
      const to = land?.getBoundingClientRect() ?? from;
      if (land) land.style.visibility = 'hidden';
      find('[data-skip]').style.opacity = '0';
      move(peek, [{ scale: 1, opacity: 1 }, { scale: 0, opacity: 0 }], { duration: 300 });
      move(
        badge,
        [{ transform: 'none', opacity: 1 }, { transform: `translate(${to.x + to.width / 2 - from.x - from.width / 2}px, ${to.y + to.height / 2 - from.y - from.height / 2}px) scale(${to.width / from.width})`, opacity: land ? 1 : 0 }],
        { duration: fly, easing: 'cubic-bezier(.6,0,.2,1)' },
      );
      move(veil, [{ '--hole': '-4px' }, { '--hole': `${Math.hypot(innerWidth, innerHeight) / 2 + 20}px` }], { duration: fly, easing: 'cubic-bezier(.6,0,.3,1)' });
      move(find('canvas'), [{ opacity: 1 }, { opacity: 0 }], { duration: fly });
      at(fly, finish);
    });

    const skip = () => finish();
    window.addEventListener('keydown', skip, { once: true });
    el.addEventListener('click', skip, { once: true });
    return () => {
      stopNumbers();
      timers.forEach((t) => window.clearTimeout(t));
      running.forEach((a) => a.cancel());
      window.removeEventListener('keydown', skip);
      if (land) land.style.visibility = '';
    };
  }, [play]);

  if (!play) return null;
  return (
    <div ref={root} aria-hidden data-opening-show className="kid-opening">
      <div data-veil className="kid-veil" />
      <canvas className="kid-fx" />
      <div data-stage className="kid-stage">
        <div data-peek className="kid-stage-peek"><Brainy /></div>
        <div data-badge className="kid-badge">
          {['', ...GEARS].map((g) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={g} src={BADGE_SRC} alt="" draggable={false} className={g} data-gear={g ? '' : undefined} />
          ))}
          <span className="kid-shine"><span data-shine /></span>
        </div>
      </div>
      <p data-skip className="kid-skip">Tap to skip</p>
    </div>
  );
}
