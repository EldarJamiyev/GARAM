/**
 * Panorama Top-Bar Particle Sweep Overlay (ported from cs2go header-particles.ts).
 * Adds 24 micro-shimmer grid cells per nav button plus an additive 64-particle
 * quadratic Bezier sweep when switching Lobby tabs (PLAY / LOADOUT / OPERATORS / SETTINGS).
 */
const PANEL_WIDTH = 670;
const WORLD_WIDTH = 32 * 35;
const PRESS_COUNT = 64;

function evalCurve(time: number, points: readonly (readonly [number, number])[]): number {
  for (let i = 1; i < points.length; i++) {
    const [end, value] = points[i];
    const [start, previous] = points[i - 1];
    if (time <= end) {
      return previous + ((time - start) / Math.max(0.0001, end - start)) * (value - previous);
    }
  }
  return points[points.length - 1][1];
}

export function setupHeaderParticles(menuEl: HTMLElement | null): {
  retrigger: (tabId?: string) => void;
  stop: () => void;
} {
  if (!menuEl || typeof document === 'undefined' || typeof menuEl.querySelector !== 'function') {
    return { retrigger: () => {}, stop: () => {} };
  }

  const nav = menuEl.querySelector<HTMLElement>('.lobby-nav');
  const header = menuEl.querySelector<HTMLElement>('.lobby-topbar');
  if (!nav || !header) {
    return { retrigger: () => {}, stop: () => {} };
  }

  const buttons = Array.from(nav.querySelectorAll<HTMLButtonElement>('.lobby-nav-tab'));
  for (const button of buttons) {
    if (button.querySelector('.nav-cell-field')) continue;
    const field = document.createElement('span');
    field.className = 'nav-cell-field';
    field.setAttribute('aria-hidden', 'true');
    for (let index = 0; index < 24; index++) {
      const cell = document.createElement('i');
      cell.className = 'nav-cell';
      cell.style.setProperty('--cell-duration', `${1800 + ((index * 739) % 2300)}ms`);
      cell.style.setProperty('--cell-delay', `${-((index * 997) % 4200)}ms`);
      cell.style.setProperty('--cell-peak', String(0.12 + ((index * 13) % 19) / 100));
      field.appendChild(cell);
    }
    button.appendChild(field);
  }

  let canvas = header.querySelector<HTMLCanvasElement>('.header-navigation-particles');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.className = 'header-navigation-particles';
    canvas.setAttribute('aria-hidden', 'true');
    header.appendChild(canvas);
  }

  const context = canvas.getContext('2d');
  const reducedMotion =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  let frame = 0;
  const stop = () => {
    if (frame && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(frame);
    }
    frame = 0;
    context?.clearRect(0, 0, canvas!.width, canvas!.height);
  };

  const retrigger = (tabKey?: string) => {
    stop();
    if (!context || document.hidden || menuEl.style.display === 'none' || reducedMotion?.matches) {
      return;
    }
    const button =
      buttons.find((b) => b.dataset.tab === tabKey || b.id === tabKey) ??
      buttons.find((b) => b.classList.contains('active'));
    if (!button) return;

    const headerRect = header.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    if (headerRect.width <= 0 || headerRect.height <= 0 || buttonRect.width <= 0) return;

    const scale = headerRect.height / 56;
    const width = PANEL_WIDTH * scale;
    const scalar = width / WORLD_WIDTH;
    const center = buttonRect.x + buttonRect.width / 2 - (headerRect.width - width) / 2;
    const halfWidth = Math.max(24, buttonRect.width * 0.42);
    const ratio = Math.min(typeof devicePixelRatio === 'number' ? devicePixelRatio : 1, 2);

    canvas!.width = Math.max(1, Math.ceil(width * ratio));
    canvas!.height = Math.max(1, Math.ceil(headerRect.height * ratio));

    const start = performance.now();
    const draw = (now: number) => {
      if (document.hidden || menuEl.style.display === 'none' || reducedMotion?.matches) {
        stop();
        return;
      }
      const age = (now - start) / 1000;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, headerRect.height);
      if (age >= 0.85) {
        frame = 0;
        return;
      }
      context.globalCompositeOperation = 'lighter';
      const extent = evalCurve(age, [
        [0, 0],
        [0.047, 0.937],
        [0.255, 0.978],
        [0.483, 0.24],
        [0.85, 0],
      ]);
      const brightness = evalCurve(age, [
        [0, 0.25],
        [0.04, 0.8],
        [0.122, 1.15],
        [0.243, 0.78],
        [0.5, 0.22],
        [0.85, 0],
      ]);

      const x0 = center - halfWidth * extent;
      const x1 = center + halfWidth * extent;
      const y = headerRect.height - 6;

      for (let i = 0; i < PRESS_COUNT; i++) {
        const t = (i + 0.5) / PRESS_COUNT;
        const hash = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
        const jitter = hash - Math.floor(hash);
        const px = x0 + (x1 - x0) * t;
        const py = y - Math.sin(t * Math.PI) * 16 * scale * (0.4 + jitter * 0.8);
        const size = (2.2 + jitter * 2.8) * scalar * 2.4;
        const alpha = Math.max(0, Math.min(1, brightness * Math.sin(t * Math.PI) * 0.72));
        context.fillStyle = i % 3 === 0 ? `rgba(224, 182, 106, ${alpha.toFixed(3)})` : `rgba(92, 168, 255, ${alpha.toFixed(3)})`;
        context.fillRect(px - size / 2, py - size / 2, size, size);
      }

      if (typeof requestAnimationFrame === 'function') {
        frame = requestAnimationFrame(draw);
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      frame = requestAnimationFrame(draw);
    }
  };

  nav.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('.lobby-nav-tab');
    if (btn) retrigger(btn.dataset.tab);
  });

  return { retrigger, stop };
}
