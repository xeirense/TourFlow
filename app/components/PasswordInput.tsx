'use client';

import { useState } from 'react';
import Icon from './Icon';

/** Password field with a show/hide button, so people can check what they typed. */
export default function PasswordInput(
  { value, onChange, placeholder, autoComplete, className = 'input h-11' }:
  { value: string; onChange: (v: string) => void; placeholder?: string; autoComplete: string; className?: string },
) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        required
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className={`${className} pr-11`}
      />
      <button
        type="button"
        onClick={() => setShow(s => !s)}
        className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-slate-400 hover:text-ink"
        aria-label={show ? 'Şifrəni gizlət' : 'Şifrəni göstər'}
        title={show ? 'Şifrəni gizlət' : 'Şifrəni göstər'}
      >
        <Icon name={show ? 'eyeOff' : 'eye'} className="w-4 h-4" />
      </button>
    </div>
  );
}
