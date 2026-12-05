'use client';

import type { ReactNode } from 'react';

/** A filter dropdown inside a GET form: choosing an option applies it at once. */
export default function FilterSelect({
  name, defaultValue, label, children, className = '',
}: { name: string; defaultValue: string; label: string; children: ReactNode; className?: string }) {
  return (
    <select
      name={name}
      defaultValue={defaultValue}
      aria-label={label}
      onChange={e => e.currentTarget.form?.requestSubmit()}
      className={`input h-9 text-sm ${className}`}
    >
      {children}
    </select>
  );
}
