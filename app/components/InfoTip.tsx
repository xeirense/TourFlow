'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Icon from './Icon';

/**
 * Small ⓘ button. Click or tap shows a short explanation; click outside, Esc or
 * scroll hides it. The popover is fixed-positioned so tables with horizontal
 * scroll do not clip it, and it is kept inside the screen on phones.
 */
export default function InfoTip({ text, label = 'Ətraflı' }: { text: React.ReactNode; label?: string }) {
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!pos) return;
    const close = (e: Event) => {
      if (e.type === 'keydown' && (e as KeyboardEvent).key !== 'Escape') return;
      if (e.type === 'mousedown' || e.type === 'touchstart') {
        const t = e.target as Node;
        if (btn.current?.contains(t) || box.current?.contains(t)) return;
      }
      setPos(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    document.addEventListener('keydown', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [pos]);

  const toggle = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (pos) { setPos(null); return; }
    const r = btn.current!.getBoundingClientRect();
    const width = Math.min(280, window.innerWidth - 24);
    const left = Math.min(Math.max(12, r.left + r.width / 2 - width / 2), window.innerWidth - width - 12);
    setPos({ top: r.bottom + 6, left, width });
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={toggle}
        aria-label={label}
        aria-expanded={!!pos}
        aria-controls={pos ? id : undefined}
        className="inline-flex items-center justify-center align-middle w-4 h-4 rounded-full text-slate-400 hover:text-brand-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 transition-colors"
      >
        <Icon name="info" className="w-3.5 h-3.5" />
      </button>
      {pos && (
        <div
          ref={box}
          id={id}
          role="tooltip"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width }}
          className="z-50 rounded-lg bg-ink text-white text-xs leading-relaxed font-normal normal-case tracking-normal text-left whitespace-normal px-3 py-2 shadow-lg"
        >
          {text}
        </div>
      )}
    </>
  );
}
