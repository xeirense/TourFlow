'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Icon from '@/app/components/Icon';
import PasswordInput from '@/app/components/PasswordInput';

/** Four single-digit boxes; calls onComplete when all four are filled. */
function PinBoxes({ value, onChange, autoFocus, label }:
  { value: string; onChange: (v: string) => void; autoFocus?: boolean; label: string }) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => { if (autoFocus) refs.current[0]?.focus(); }, [autoFocus]);

  function setAt(i: number, d: string) {
    const arr = value.padEnd(4, ' ').split('');
    arr[i] = d || ' ';
    const next = arr.join('').replace(/\s+$/, '');
    onChange(next);
    if (d && i < 3) refs.current[i + 1]?.focus();
  }

  return (
    <div className="flex justify-center gap-3" role="group" aria-label={label}>
      {[0, 1, 2, 3].map(i => (
        <input
          key={i}
          ref={el => { refs.current[i] = el; }}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={1}
          aria-label={`${label} — ${i + 1}-ci rəqəm`}
          value={value[i]?.trim() ?? ''}
          onChange={e => setAt(i, e.target.value.replace(/\D/g, '').slice(-1))}
          onKeyDown={e => {
            if (e.key === 'Backspace' && !value[i]?.trim() && i > 0) refs.current[i - 1]?.focus();
          }}
          onPaste={e => {
            const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 4);
            if (digits) { e.preventDefault(); onChange(digits); refs.current[Math.min(digits.length, 3)]?.focus(); }
          }}
          className="w-12 h-14 rounded-xl border border-slate-300 bg-white text-center text-xl font-semibold text-ink focus:outline-none focus:ring-2 focus:ring-ink/20 focus:border-ink"
        />
      ))}
    </div>
  );
}

export default function PinGate({ hasPin }: { hasPin: boolean }) {
  const router = useRouter();
  const [mode, setMode]   = useState<'enter' | 'set' | 'forgot'>(hasPin ? 'enter' : 'set');
  const [pin, setPin]     = useState('');
  const [pin2, setPin2]   = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy]   = useState(false);

  async function call(body: Record<string, string>) {
    setBusy(true); setError('');
    try {
      const r = await fetch('/api/owner-pin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setError(j.error ?? 'Xəta baş verdi'); return false; }
      return true;
    } finally { setBusy(false); }
  }

  async function submitEnter(p = pin) {
    if (p.length !== 4) return;
    if (await call({ action: 'unlock', pin: p })) router.refresh();
    else setPin('');
  }

  async function submitSet() {
    if (pin.length !== 4) { setError('4 rəqəm yazın'); return; }
    if (pin !== pin2)     { setError('PIN-lər eyni deyil'); setPin2(''); return; }
    if (await call({ action: 'set', pin })) router.refresh();
  }

  async function submitForgot() {
    if (await call({ action: 'reset', password })) {
      setPassword(''); setPin(''); setPin2(''); setMode('set');
    }
  }

  return (
    <main className="max-w-md mx-auto px-4 sm:px-6 py-16">
      <div className="card p-8 text-center">
        <span className="inline-flex w-14 h-14 rounded-2xl bg-ink text-white items-center justify-center">
          <Icon name="shield" className="w-6 h-6" />
        </span>
        <h1 className="text-xl font-semibold text-ink mt-4">Rəhbər paneli</h1>

        {mode === 'enter' && (
          <>
            <p className="text-sm text-slate-500 mt-1">Davam etmək üçün 4 rəqəmli PIN-i yazın</p>
            <form className="mt-6 space-y-4" onSubmit={e => { e.preventDefault(); submitEnter(); }}>
              <PinBoxes value={pin} autoFocus label="PIN" onChange={v => { setPin(v); setError(''); if (v.length === 4) submitEnter(v); }} />
              {error && <p className="text-sm text-red-600">{error}</p>}
              <button type="submit" disabled={busy || pin.length !== 4} className="btn btn-md btn-dark w-full">
                {busy ? 'Yoxlanılır…' : 'Daxil ol'}
              </button>
            </form>
            <button onClick={() => { setMode('forgot'); setError(''); }} className="mt-4 text-sm text-slate-500 hover:text-ink">
              PIN-i unutmusunuz?
            </button>
          </>
        )}

        {mode === 'set' && (
          <>
            <p className="text-sm text-slate-500 mt-1">
              Panel yalnız sizin üçündür. 4 rəqəmli PIN təyin edin — menecerlər və kənar şəxslər bu bölməyə daxil ola bilməyəcək.
            </p>
            <form className="mt-6 space-y-5" onSubmit={e => { e.preventDefault(); submitSet(); }}>
              <div>
                <p className="label text-center">Yeni PIN</p>
                <PinBoxes value={pin} autoFocus label="Yeni PIN" onChange={v => { setPin(v); setError(''); }} />
              </div>
              <div>
                <p className="label text-center">PIN-i təkrarlayın</p>
                <PinBoxes value={pin2} label="PIN təkrarı" onChange={v => { setPin2(v); setError(''); }} />
              </div>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <button type="submit" disabled={busy || pin.length !== 4 || pin2.length !== 4} className="btn btn-md btn-dark w-full">
                {busy ? 'Saxlanılır…' : 'PIN-i təyin et'}
              </button>
            </form>
          </>
        )}

        {mode === 'forgot' && (
          <>
            <p className="text-sm text-slate-500 mt-1">
              Hesab şifrənizi yazın — köhnə PIN silinəcək və yenisini təyin edəcəksiniz.
            </p>
            <form className="mt-6 space-y-4 text-left" onSubmit={e => { e.preventDefault(); submitForgot(); }}>
              <div>
                <label className="label">Hesab şifrəsi</label>
                <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
              </div>
              {error && <p className="text-sm text-red-600 text-center">{error}</p>}
              <button type="submit" disabled={busy || !password} className="btn btn-md btn-dark w-full">
                {busy ? 'Yoxlanılır…' : 'PIN-i sıfırla'}
              </button>
            </form>
            <button onClick={() => { setMode('enter'); setError(''); }} className="mt-4 text-sm text-slate-500 hover:text-ink">
              Geri qayıt
            </button>
          </>
        )}

        <p className="mt-6 pt-5 border-t border-slate-100 text-xs text-slate-400 flex items-center justify-center gap-1.5">
          <Icon name="lock" className="w-3.5 h-3.5" />
          PIN bu brauzerdə 8 saat yadda qalır
        </p>
      </div>
    </main>
  );
}
