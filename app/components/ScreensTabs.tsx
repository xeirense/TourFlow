'use client';

import { useState } from 'react';
import Icon from '@/app/components/Icon';

// Real screenshots of the product (sample data), switched by tabs on the landing page.
const SCREENS: { key: string; label: string; src: string; w: number; h: number; url: string; alt: string; phone?: boolean }[] = [
  { key: 'rehber',  label: 'Rəhbər paneli',   src: '/screens/owner-panel.jpg',    w: 1600, h: 790,  url: 'thetourflow.com/dashboard/rehber',    alt: 'Rəhbər paneli: menecerlərin nəticələrinin müqayisəsi' },
  { key: 'offers',  label: 'Təkliflər',       src: '/screens/dashboard.jpg',      w: 1600, h: 1000, url: 'thetourflow.com/dashboard',           alt: 'Təkliflər: baxışlar və müştəri reaksiyaları' },
  { key: 'stats',   label: 'Analitika',       src: '/screens/analytics-losses.jpg', w: 1420, h: 612, url: 'thetourflow.com/dashboard/analytics', alt: 'Satış hunisi və satışın itdiyi yerlər' },
  { key: 'docs',    label: 'Sənədlər',        src: '/screens/documents-page.jpg', w: 1600, h: 1000, url: 'thetourflow.com/dashboard/documents', alt: 'Müqavilə, qəbz, voucher və viza siyahısı' },
  { key: 'client',  label: 'Müştəri (mobil)', src: '/screens/phone-offer.jpg',    w: 780,  h: 1688, url: 'thetourflow.com/offer/…',             alt: 'Müştərinin telefonda açdığı təklif səhifəsi', phone: true },
];

export default function ScreensTabs() {
  const [active, setActive] = useState(SCREENS[0].key);
  const s = SCREENS.find(x => x.key === active)!;

  return (
    <div>
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white border border-slate-200/70 w-fit max-w-full">
        {SCREENS.map(x => (
          <button
            key={x.key}
            type="button"
            onClick={() => setActive(x.key)}
            className={`h-9 px-3.5 rounded-lg text-sm font-medium transition-colors duration-state ${
              x.key === active ? 'bg-ink text-white' : 'text-slate-600 hover:bg-canvas hover:text-ink'
            }`}
          >
            {x.label}
          </button>
        ))}
      </div>

      <div className="mt-6 rounded-card border border-slate-200/70 bg-white overflow-hidden shadow-lift">
        <div className="h-10 bg-slate-50 border-b border-slate-200/70 flex items-center gap-3 px-4" aria-hidden="true">
          <span className="flex gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
          </span>
          <span className="mx-auto inline-flex items-center gap-1.5 rounded-md bg-white border border-slate-200 px-3 py-1 text-[11px] text-slate-500 font-mono truncate">
            <Icon name="lock" className="w-3 h-3" />{s.url}
          </span>
        </div>
        {s.phone ? (
          <div className="bg-canvas py-8 flex justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.src} width={s.w} height={s.h} alt={s.alt} className="w-[260px] h-auto rounded-[1.8rem] border-[6px] border-ink block" />
          </div>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={s.src} width={s.w} height={s.h} alt={s.alt} className="w-full h-auto block" />
        )}
      </div>
      <p className="mt-3 text-center text-xs text-slate-500">Nümunə data ilə real panel görüntüsü</p>
    </div>
  );
}
