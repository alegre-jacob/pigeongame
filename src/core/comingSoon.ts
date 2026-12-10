import type { GameModule } from './types';
import { theme } from './theme';

/** Placeholder GameModule for games not built yet. Renders a card with a "skip" button. */
export function comingSoon(id: string, name: string, emoji: string): GameModule {
  return {
    id,
    mount(el, ctx) {
      const box = document.createElement('div');
      box.style.cssText = `position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;font-family:${theme.font.display};color:${theme.color.ink};text-align:center;padding:24px`;
      box.innerHTML = `<div style="font-size:64px">${emoji}</div><div style="font-size:24px;font-weight:600">${name}</div><div style="color:${theme.color.inkSoft}">Coming soon</div>`;
      const btn = document.createElement('button');
      btn.textContent = 'Skip';
      btn.style.cssText = `margin-top:8px;padding:10px 20px;border-radius:999px;border:${theme.outline}px solid ${theme.color.ink};background:${theme.color.sun};font:600 16px ${theme.font.display};color:${theme.color.ink};cursor:pointer`;
      btn.onclick = () => ctx.onFinish(0, { summary: 'Not playable yet' });
      box.appendChild(btn);
      el.appendChild(box);
      ctx.onHud({ status: 'Coming soon' });
      return () => box.remove();
    },
  };
}
