'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import { PLANS, getEffectivePlan, getTrialDaysLeft, type ProfilePlanData, type PlanTier } from '@/lib/planConfig';
import UpgradeSection from '@/app/components/UpgradeSection';
import Icon from '@/app/components/Icon';
import { PageTitle } from '@/app/components/AppHeader';

// ─── Layout helpers ───────────────────────────────────────────────────────────
function SettingsRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid md:grid-cols-[240px_1fr] gap-4 md:gap-8 py-8 border-t border-slate-200 first:border-t-0 first:pt-0">
      <div>
        <h2 className="text-sm font-semibold text-ink">{title}</h2>
        <p className="text-xs text-slate-500 mt-1 leading-relaxed">{description}</p>
      </div>
      <div>{children}</div>
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${
        on ? 'bg-brand-600' : 'bg-slate-200'
      }`}
    >
      <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
        on ? 'translate-x-[18px]' : 'translate-x-0.5'
      }`} />
    </button>
  );
}

function Notice({ kind, children }: { kind: 'error' | 'success'; children: React.ReactNode }) {
  return (
    <p className={`text-xs inline-flex items-center gap-1.5 ${kind === 'error' ? 'text-red-600' : 'text-brand-700'}`}>
      <Icon name={kind === 'error' ? 'alert' : 'check'} className="w-3.5 h-3.5" />
      {children}
    </p>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────
export default function SettingsPage() {
  const router = useRouter();

  // ── Profile fields ──────────────────────────────────────────────────────────
  const [agencyName,   setAgencyName]   = useState('');
  const [agencyLogo,   setAgencyLogo]   = useState('');
  const [whatsapp,     setWhatsapp]     = useState('');
  const [managerName,  setManagerName]  = useState('');
  const [isOwner,      setIsOwner]      = useState(true);
  const [loading,      setLoading]      = useState(false);
  const [uploading,    setUploading]    = useState(false);
  const [saved,        setSaved]        = useState(false);
  const [error,        setError]        = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // ── Plan data ───────────────────────────────────────────────────────────────
  const [planData, setPlanData] = useState<Partial<ProfilePlanData>>({});

  // Load current profile
  useEffect(() => {
    fetch('/api/auth/profile')
      .then(r => {
        if (!r.ok) throw new Error('unauthenticated');
        return r.json();
      })
      .then(p => {
        if (p.agency_name)  setAgencyName(p.agency_name);
        if (p.agency_logo)  setAgencyLogo(p.agency_logo);
        if (p.whatsapp)     setWhatsapp(p.whatsapp);
        if (p.manager_name) setManagerName(p.manager_name);
        setIsOwner(p.isOwner !== false);
        setPlanData({
          plan_tier:           p.plan_tier,
          subscription_status: p.subscription_status,
          trial_ends_at:       p.trial_ends_at,
          monthly_offers_used: p.monthly_offers_used,
          monthly_reset_at:    p.monthly_reset_at,
        });
      })
      .catch(() => {});
  }, []);

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: form });
      if (res.ok) {
        const { url } = await res.json();
        setAgencyLogo(url);
      } else {
        const { error: msg } = await res.json().catch(() => ({}));
        setError(msg ?? 'Şəkil yüklənmədi');
      }
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    const res = await fetch('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agencyName, agencyLogo, whatsapp, managerName }),
    });

    if (res.ok) {
      setSaved(true);
      router.refresh();
      setTimeout(() => setSaved(false), 2500);
    } else {
      setError('Yadda saxlamaq alınmadı');
    }

    setLoading(false);
  }

  // ── Plan display ────────────────────────────────────────────────────────────
  const effectiveTier: PlanTier = planData.plan_tier
    ? getEffectivePlan(planData as ProfilePlanData)
    : 'growth';
  const planInfo      = PLANS[effectiveTier];
  const trialDaysLeft = getTrialDaysLeft(planData.trial_ends_at ?? null);
  const isTrialing    = planData.subscription_status === 'trialing' && trialDaysLeft > 0;
  const monthlyUsed   = planData.monthly_offers_used ?? 0;
  const monthlyLimit  = planInfo.limits.monthlyOfferLimit;
  const usagePct      = monthlyLimit ? Math.min(100, Math.round((monthlyUsed / monthlyLimit) * 100)) : 0;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
      <PageTitle title={isOwner ? 'Ayarlar' : 'Profilim'} subtitle={isOwner ? 'Agentlik profili, plan və bildirişlər' : 'Adınız, əlaqə nömrəniz, bildirişlər və şifrə'} />

      <div className="card p-6 sm:p-8">

        {/* ── Plan ─────────────────────────────────────────────────────────── */}
        {isOwner && planData.plan_tier && (
          <SettingsRow title="Plan" description="Cari abunəniz və bu ayın istifadəsi.">
            <div className="rounded-lg border border-slate-200 p-4">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <p className="text-lg font-semibold text-ink tracking-tight">{planInfo.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isTrialing
                      ? `Pulsuz sınaq — ${trialDaysLeft} gün qalıb`
                      : planData.subscription_status === 'active'
                      ? 'Aktiv abunə'
                      : planData.subscription_status === 'canceled'
                      ? 'Abunə dayandırılıb'
                      : planData.subscription_status}
                  </p>
                </div>
                <Link href="/dashboard/plan" className="btn btn-sm btn-secondary">
                  Planı dəyiş
                </Link>
              </div>
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-500">Bu ay yaradılan təkliflər <span className="text-slate-400">(silinənlər də sayılır)</span></span>
                  <span className="text-ink font-medium">
                    {monthlyUsed} / {monthlyLimit == null ? 'limitsiz' : monthlyLimit}
                  </span>
                </div>
                {monthlyLimit != null && (
                  <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-brand-600 rounded-full" style={{ width: `${usagePct}%` }} />
                  </div>
                )}
              </div>
            </div>
          </SettingsRow>
        )}

        {/* ── Agency profile ───────────────────────────────────────────────── */}
        <SettingsRow
          title={isOwner ? 'Agentlik profili' : 'Profiliniz'}
          description={isOwner
            ? 'Bu məlumatlar müştərinin gördüyü təklif səhifəsində göstərilir.'
            : 'Adınız və WhatsApp nömrəniz müştərinin gördüyü təklif səhifəsində görünür.'}
        >
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              {isOwner && (
              <div>
                <label className="label">Agentlik adı</label>
                <input type="text" value={agencyName} onChange={e => setAgencyName(e.target.value)}
                  placeholder="Sunrise Travel" className="input" />
              </div>
              )}
              <div>
                <label className="label">{isOwner ? 'Menecerin adı' : 'Adınız və soyadınız'}</label>
                <input type="text" value={managerName} onChange={e => setManagerName(e.target.value)}
                  placeholder="Əli Əliyev" className="input" />
              </div>
            </div>

            <div>
              <label className="label">WhatsApp nömrəsi</label>
              <input type="tel" value={whatsapp} onChange={e => setWhatsapp(e.target.value)}
                placeholder="+994 50 000 00 00" className="input sm:max-w-xs" />
            </div>

            {isOwner && (
            <div>
              <label className="label">Loqo</label>
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden flex-shrink-0">
                  {agencyLogo ? (
                    <Image src={agencyLogo} alt="Loqo" width={56} height={56} className="object-contain w-full h-full" unoptimized />
                  ) : (
                    <Icon name="image" className="w-5 h-5 text-slate-300" />
                  )}
                </div>
                <input ref={fileRef} type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={uploading} className="btn btn-sm btn-secondary">
                  <Icon name="upload" className="w-3.5 h-3.5" />
                  {uploading ? 'Yüklənir…' : agencyLogo ? 'Dəyiş' : 'Yüklə'}
                </button>
                {agencyLogo && (
                  <button type="button" onClick={() => setAgencyLogo('')} className="btn btn-sm btn-ghost">
                    Sil
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-2">PNG və ya JPG, maksimum 5 MB.</p>
            </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <button type="submit" disabled={loading || uploading} className="btn btn-md btn-primary">
                {loading ? 'Saxlanılır…' : 'Yadda saxla'}
              </button>
              {saved && <Notice kind="success">Yadda saxlandı</Notice>}
              {error && <Notice kind="error">{error}</Notice>}
            </div>
          </form>
        </SettingsRow>

        {/* ── Telegram ─────────────────────────────────────────────────────── */}
        <SettingsRow
          title="Telegram bildirişləri"
          description="Müştəri təklifi açanda, cavab verəndə və ya otel seçəndə telefonunuza dərhal mesaj gəlsin."
        >
          <TelegramSection />
        </SettingsRow>

        {/* ── Notification preferences ────────────────────────────────────── */}
        <SettingsRow
          title="Bildiriş qaydaları"
          description="Hansı bildirişlərin nə vaxt göndəriləcəyini seçin."
        >
          <NotificationSettingsSection remindersAvailable={planInfo.features.clientReminders} />
        </SettingsRow>

        {/* ── Legal details for documents ─────────────────────────────────── */}
        {isOwner && <LegalDocsRow />}

        {/* ── Owner panel PIN (Pro owners only) ────────────────────────────── */}
        <OwnerPinRow />

        {/* ── Password ─────────────────────────────────────────────────────── */}
        <div id="sifre" className="scroll-mt-24" />
        <SettingsRow title="Şifrə və təhlükəsizlik" description="Şifrəni dəyişmək üçün hesabın e-poçtuna təsdiq linki göndərilir.">
          <ChangePasswordSection />
        </SettingsRow>
      </div>

      {isOwner && !planInfo.features.clientReminders && (
        <div className="mt-6">
          <UpgradeSection
            items={[
              { icon: 'bell',     title: 'Avtomatik xatırlatmalar', desc: 'Cavab gəlməyəndə və təklif bitəndə sistem özü xatırladır' },
              { icon: 'download', title: 'Müştəri bazasını ixrac',  desc: 'Bütün müştəriləri CSV/Excel faylı kimi yükləyin' },
              { icon: 'users',    title: 'Daha böyük komanda',      desc: 'Rəhbər + 4 menecer, limitsiz təklif' },
            ]}
          />
        </div>
      )}
    </main>
  );
}

// ─── Telegram ─────────────────────────────────────────────────────────────────
function TelegramSection() {
  const [status,     setStatus]     = useState<'loading' | 'connected' | 'disconnected'>('loading');
  const [chatId,     setChatId]     = useState<number | null>(null);
  const [deepLink,   setDeepLink]   = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [testing,    setTesting]    = useState(false);
  const [testOk,     setTestOk]     = useState(false);
  const [tgError,    setTgError]    = useState('');

  function refreshStatus() {
    fetch('/api/admin/telegram-settings')
      .then(r => r.json())
      .then(d => {
        setStatus(d.connected ? 'connected' : 'disconnected');
        setChatId(d.chatId ?? null);
      })
      .catch(() => setStatus('disconnected'));
  }

  useEffect(() => { refreshStatus(); }, []);

  async function handleConnect() {
    setConnecting(true);
    setTgError('');
    try {
      const res  = await fetch('/api/telegram/connect', { method: 'POST' });
      const data = await res.json();
      if (data.deepLink) {
        setDeepLink(data.deepLink);
      } else {
        setTgError('Telegram botu hələ qoşulmayıb. Bir az sonra yenidən cəhd edin.');
      }
    } catch {
      setTgError('Xəta baş verdi. Yenidən cəhd edin.');
    } finally {
      setConnecting(false);
    }
  }

  async function handleDisconnect() {
    await fetch('/api/admin/telegram-settings', { method: 'DELETE' });
    setStatus('disconnected');
    setChatId(null);
    setDeepLink(null);
  }

  async function handleTest() {
    setTesting(true);
    setTestOk(false);
    try {
      await fetch('/api/admin/telegram-test', { method: 'POST' });
      setTestOk(true);
      setTimeout(() => setTestOk(false), 3000);
    } finally {
      setTesting(false);
    }
  }

  if (status === 'loading') {
    return <div className="h-16 rounded-lg bg-slate-100 animate-pulse" />;
  }

  return (
    <div className="space-y-3">
      {status === 'connected' && (
        <div className="rounded-lg border border-slate-200 p-4 flex items-center gap-3 flex-wrap">
          <span className="w-8 h-8 rounded-full bg-brand-50 text-brand-700 flex items-center justify-center flex-shrink-0">
            <Icon name="check" className="w-4 h-4" strokeWidth={2.25} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-ink">Telegram qoşulub</p>
            {chatId && <p className="text-xs text-slate-500">Chat ID: {chatId}</p>}
          </div>
          <button onClick={handleTest} disabled={testing} className="btn btn-sm btn-secondary">
            <Icon name={testOk ? 'check' : 'send'} className="w-3.5 h-3.5" />
            {testOk ? 'Göndərildi' : testing ? 'Göndərilir…' : 'Test mesajı'}
          </button>
          <button onClick={handleDisconnect} className="btn btn-sm btn-ghost hover:text-red-600">
            Ayır
          </button>
        </div>
      )}

      {status === 'disconnected' && !deepLink && (
        <button onClick={handleConnect} disabled={connecting} className="btn btn-md btn-dark">
          <Icon name="send" className="w-4 h-4" />
          {connecting ? 'Hazırlanır…' : 'Telegram-a qoş'}
        </button>
      )}

      {status === 'disconnected' && deepLink && (
        <div className="rounded-lg border border-slate-200 p-4 space-y-3">
          <p className="text-sm text-ink">Telegram-da botu açın və <span className="font-medium">Start</span> düyməsini basın.</p>
          <div className="flex items-center gap-2 flex-wrap">
            <a href={deepLink} target="_blank" rel="noopener noreferrer" className="btn btn-md btn-primary">
              <Icon name="send" className="w-4 h-4" />
              Telegram-da aç
            </a>
            <button onClick={() => { setDeepLink(null); refreshStatus(); }} className="btn btn-md btn-secondary">
              Qoşuldu, yoxla
            </button>
          </div>
          <p className="text-xs text-slate-500">Link 15 dəqiqə etibarlıdır.</p>
        </div>
      )}

      {tgError && <Notice kind="error">{tgError}</Notice>}
    </div>
  );
}

// ─── Notification preferences ────────────────────────────────────────────────
function NotificationSettingsSection({ remindersAvailable }: { remindersAvailable: boolean }) {
  const supabase = createSupabaseBrowserClient();

  interface NotifSettings {
    quietStart: number;
    quietEnd: number;
    highEnabled: boolean;
    normalEnabled: boolean;
    lowEnabled: boolean;
  }

  const [settings, setSettings] = useState<NotifSettings>({
    quietStart: 22, quietEnd: 9,
    highEnabled: true, normalEnabled: true, lowEnabled: true,
  });
  const [saved,  setSaved]  = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from('agency_profiles')
        .select('notification_settings')
        .eq('id', user.id)
        .maybeSingle();
      if (data?.notification_settings) {
        setSettings(s => ({ ...s, ...data.notification_settings }));
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      await supabase
        .from('agency_profiles')
        .update({ notification_settings: settings })
        .eq('id', user.id);
    }
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    setSaving(false);
  }

  const hours = Array.from({ length: 24 }, (_, i) => i);

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
        {([
          { key: 'highEnabled',   label: 'Vacib hadisələr',   desc: 'İlk baxış, müştərinin cavabı və otel seçimi — dərhal' },
          { key: 'normalEnabled', label: 'Təkrar baxışlar',    desc: 'Eyni təklifə təkrar baxış — 3 saatda bir dəfə' },
          { key: 'lowEnabled',    label: 'Xatırlatmalar',      desc: 'Sakit saatlarda göndərilmir' },
        ] as { key: 'highEnabled' | 'normalEnabled' | 'lowEnabled'; label: string; desc: string }[])
          .filter(r => r.key !== 'lowEnabled' || remindersAvailable)
          .map(({ key, label, desc }) => (
          <div key={key} className="flex items-center justify-between gap-4 px-4 py-3">
            <div>
              <p className="text-sm text-ink">{label}</p>
              <p className="text-xs text-slate-500 mt-0.5">{desc}</p>
            </div>
            {key === 'lowEnabled' && !remindersAvailable ? (
              <Link href="/dashboard/plan" className="btn btn-sm btn-secondary flex-shrink-0">Planlara bax</Link>
            ) : (
              <Switch on={settings[key]} label={label} onChange={() => setSettings(s => ({ ...s, [key]: !s[key] }))} />
            )}
          </div>
        ))}
      </div>

      <div>
        <p className="label">Sakit saatlar (Bakı vaxtı)</p>
        <div className="flex items-center gap-2">
          <select
            value={settings.quietStart}
            onChange={e => setSettings(s => ({ ...s, quietStart: parseInt(e.target.value) }))}
            className="input w-28"
            aria-label="Başlanğıc"
          >
            {hours.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
          </select>
          <span className="text-slate-400 text-sm">—</span>
          <select
            value={settings.quietEnd}
            onChange={e => setSettings(s => ({ ...s, quietEnd: parseInt(e.target.value) }))}
            className="input w-28"
            aria-label="Bitmə"
          >
            {hours.map(h => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
          </select>
        </div>
        <p className="text-xs text-slate-500 mt-2">Bu aralıqda yalnız vacib hadisələr göndərilir.</p>
      </div>

      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={saving} className="btn btn-md btn-primary">
          {saving ? 'Saxlanılır…' : 'Yadda saxla'}
        </button>
        {saved && <Notice kind="success">Yadda saxlandı</Notice>}
      </div>
    </div>
  );
}

// ─── Password ─────────────────────────────────────────────────────────────────
// The password is never changed inline: a confirmation link goes to the
// account's own e-mail, so only the person with access to that inbox can set
// a new password (an open/unattended session is not enough).
function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  if (!domain) return email;
  const visible = name.slice(0, 2);
  return `${visible}${'•'.repeat(Math.max(2, name.length - 2))}@${domain}`;
}

function ChangePasswordSection() {
  const [email,   setEmail]   = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent,    setSent]    = useState(false);
  const [error,   setError]   = useState('');

  useEffect(() => {
    createSupabaseBrowserClient().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? null));
  }, []);

  async function sendLink() {
    if (!email) return;
    setSending(true);
    setError('');
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ email }),
      });
      if (!res.ok) throw new Error();
      setSent(true);
    } catch {
      setError('Link göndərilmədi. Bir az sonra yenidən cəhd edin.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 p-4 flex items-start gap-3">
        <span className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center flex-shrink-0">
          <Icon name="lock" className="w-4 h-4" />
        </span>
        <div className="text-sm">
          <p className="text-ink">Şifrə yalnız e-poçt təsdiqi ilə dəyişdirilir</p>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Təsdiq linki {email ? <span className="font-medium text-slate-700">{maskEmail(email)}</span> : 'hesabınızın e-poçtuna'} ünvanına göndəriləcək.
            Linki açıb yeni şifrəni təyin edin. Link 1 saat etibarlıdır.
          </p>
        </div>
      </div>

      {sent ? (
        <Notice kind="success">Link göndərildi — e-poçtunuzu yoxlayın (Spam qovluğunu da)</Notice>
      ) : (
        <div className="flex items-center gap-3">
          <button type="button" onClick={sendLink} disabled={sending || !email} className="btn btn-md btn-dark">
            <Icon name="mail" className="w-4 h-4" />
            {sending ? 'Göndərilir…' : 'Təsdiq linki göndər'}
          </button>
          {error && <Notice kind="error">{error}</Notice>}
        </div>
      )}
    </div>
  );
}

// ─── Owner panel PIN ──────────────────────────────────────────────────────────
function OwnerPinRow() {
  const [state, setState] = useState<{ available: boolean; hasPin: boolean } | null>(null);
  const [open, setOpen]   = useState(false);
  const [cur, setCur]     = useState('');
  const [next, setNext]   = useState('');
  const [next2, setNext2] = useState('');
  const [msg, setMsg]     = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy]   = useState(false);

  useEffect(() => {
    fetch('/api/owner-pin').then(r => r.json()).then(setState).catch(() => setState(null));
  }, []);

  if (!state?.available) return null;

  async function change() {
    setMsg(null);
    if (!/^\d{4}$/.test(next)) { setMsg({ ok: false, text: 'Yeni PIN 4 rəqəm olmalıdır' }); return; }
    if (next !== next2)          { setMsg({ ok: false, text: 'Yeni PIN-lər eyni deyil' }); return; }
    setBusy(true);
    const r = await fetch('/api/owner-pin', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'change', pin: cur, newPin: next }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { setMsg({ ok: true, text: 'PIN dəyişdirildi. Digər brauzerlərdə panel yenidən PIN istəyəcək.' }); setOpen(false); setCur(''); setNext(''); setNext2(''); }
    else setMsg({ ok: false, text: j.error ?? 'PIN dəyişmədi' });
  }

  const pinInput = (v: string, set: (s: string) => void, label: string) => (
    <div>
      <label className="label">{label}</label>
      <input
        type="password" inputMode="numeric" maxLength={4} autoComplete="off"
        value={v} onChange={e => set(e.target.value.replace(/\D/g, '').slice(0, 4))}
        className="input w-32 tracking-[0.5em] text-center"
      />
    </div>
  );

  return (
    <SettingsRow
      title="Rəhbər paneli PIN-i"
      description="Rəhbər paneli 4 rəqəmli PIN ilə qorunur. Menecerlər bu bölməni görmür və daxil ola bilmir."
    >
      {!state.hasPin ? (
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-slate-600">PIN hələ təyin olunmayıb. Paneli ilk dəfə açanda təyin edəcəksiniz.</p>
          <Link href="/dashboard/rehber" className="btn btn-sm btn-dark flex-shrink-0">Paneli aç</Link>
        </div>
      ) : !open ? (
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm text-slate-600 flex items-center gap-2">
            <Icon name="shield" className="w-4 h-4 text-slate-500" /> PIN aktivdir
          </p>
          <button type="button" onClick={() => { setOpen(true); setMsg(null); }} className="btn btn-sm btn-secondary">PIN-i dəyiş</button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-4">
            {pinInput(cur, setCur, 'Hazırkı PIN')}
            {pinInput(next, setNext, 'Yeni PIN')}
            {pinInput(next2, setNext2, 'Yeni PIN (təkrar)')}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={change} disabled={busy} className="btn btn-md btn-dark">{busy ? 'Saxlanılır…' : 'PIN-i dəyiş'}</button>
            <button type="button" onClick={() => setOpen(false)} className="btn btn-md btn-ghost">Ləğv</button>
          </div>
          <p className="text-xs text-slate-500">Hazırkı PIN-i unutmusunuzsa, Rəhbər panelində “PIN-i unutmusunuz?” ilə hesab şifrəsi vasitəsilə sıfırlayın.</p>
        </div>
      )}
      {msg && <p className={`text-sm mt-3 ${msg.ok ? 'text-brand-700' : 'text-red-600'}`}>{msg.text}</p>}
    </SettingsRow>
  );
}

// ─── Legal details for documents ──────────────────────────────────────────────
const LEGAL_FIELDS: { key: string; label: string; ph: string; wide?: boolean }[] = [
  { key: 'legal_name',    label: 'Hüquqi ad',            ph: '“Atlas Travel” MMC' },
  { key: 'voen',          label: 'VÖEN',                  ph: '1234567891' },
  { key: 'director_name', label: 'Direktor',              ph: 'Ad Soyad' },
  { key: 'license_no',    label: 'Lisenziya nömrəsi',     ph: 'İstəyə görə' },
  { key: 'phone',         label: 'Ofis telefonu',         ph: '+994 12 555 00 00' },
  { key: 'email',         label: 'Email',                 ph: 'info@agentlik.az' },
  { key: 'address',       label: 'Ünvan',                 ph: 'Bakı şəhəri, ...', wide: true },
  { key: 'bank_details',  label: 'Bank rekvizitləri',     ph: 'Bank, IBAN, SWIFT', wide: true },
];

function LegalDocsRow() {
  const [legal, setLegal]   = useState<Record<string, string>>({});
  const [isOwner, setIsOwner] = useState(false);
  const [defTpl, setDefTpl] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg]       = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/agency/legal').then(r => r.json()).then(j => {
      const l: Record<string, string> = {};
      for (const [k, v] of Object.entries(j.legal ?? {})) l[k] = (v as string) ?? '';
      if (!l.contract_template) l.contract_template = j.defaultTemplate ?? '';
      setLegal(l); setIsOwner(!!j.isOwner); setDefTpl(j.defaultTemplate ?? ''); setLoaded(true);
    }).catch(() => setLoaded(true));
  }, []);

  async function save() {
    setSaving(true); setMsg(null);
    const r = await fetch('/api/agency/legal', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(legal) });
    const j = await r.json().catch(() => ({}));
    setSaving(false);
    setMsg(r.ok ? { ok: true, text: 'Yadda saxlandı' } : { ok: false, text: j.error ?? 'Saxlanmadı' });
  }

  async function uploadStamp(file: File) {
    setUploading(true); setMsg(null);
    const fd = new FormData(); fd.append('file', file);
    const r = await fetch('/api/upload', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    setUploading(false);
    if (r.ok && j.url) setLegal(l => ({ ...l, stamp_url: j.url }));
    else setMsg({ ok: false, text: j.error ?? 'Şəkil yüklənmədi' });
  }

  if (!loaded) return null;

  return (
    <div id="senedler" className="scroll-mt-24">
      <SettingsRow
        title="Sənəd məlumatları"
        description="Müqavilə, qəbz və voucher-də görünən rekvizitlər, möhür və müqavilə mətni."
      >
        {!isOwner ? (
          <p className="text-sm text-slate-600">Bu məlumatları agentlik rəhbəri doldurur və dəyişir.</p>
        ) : (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              {LEGAL_FIELDS.map(f => (
                <div key={f.key} className={f.wide ? 'sm:col-span-2' : ''}>
                  <label className="label" htmlFor={`legal-${f.key}`}>{f.label}</label>
                  <input
                    id={`legal-${f.key}`} className="input" placeholder={f.ph}
                    value={legal[f.key] ?? ''} onChange={e => setLegal(l => ({ ...l, [f.key]: e.target.value }))}
                  />
                </div>
              ))}
            </div>

            <div>
              <p className="label">Möhür / imza şəkli (PNG və ya JPG)</p>
              <div className="flex items-center gap-3">
                {legal.stamp_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={legal.stamp_url} alt="Möhür" className="w-16 h-16 object-contain rounded-lg border border-slate-200 bg-white" />
                  : <span className="w-16 h-16 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-400"><Icon name="image" className="w-5 h-5" /></span>}
                <label className="btn btn-sm btn-secondary cursor-pointer">
                  <Icon name="upload" className="w-3.5 h-3.5" />
                  {uploading ? 'Yüklənir…' : legal.stamp_url ? 'Dəyiş' : 'Yüklə'}
                  <input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f) uploadStamp(f); }} />
                </label>
                {legal.stamp_url && (
                  <button type="button" onClick={() => setLegal(l => ({ ...l, stamp_url: '' }))} className="btn btn-sm btn-ghost">Sil</button>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between gap-3">
                <label className="label" htmlFor="legal-template">Müqavilə mətni</label>
                <button type="button" onClick={() => setLegal(l => ({ ...l, contract_template: defTpl }))} className="text-xs text-slate-500 hover:text-ink">Nümunəyə qaytar</button>
              </div>
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-2">
                Bu mətn nümunədir — istifadədən əvvəl hüquqşünasla yoxlayın.
              </p>
              <textarea
                id="legal-template" rows={12} className="input h-auto py-2.5 font-mono text-xs leading-relaxed"
                value={legal.contract_template ?? ''} onChange={e => setLegal(l => ({ ...l, contract_template: e.target.value }))}
              />
              <p className="text-xs text-slate-500 mt-2 leading-relaxed">
                Avtomatik dolan sahələr: {'{{client_name}}'}, {'{{passport_no}}'}, {'{{destination}}'}, {'{{dates}}'}, {'{{nights}}'}, {'{{hotel}}'}, {'{{meal}}'}, {'{{travelers}}'}, {'{{includes}}'}, {'{{total}}'}, {'{{deposit}}'}, {'{{remaining}}'}, {'{{remaining_due}}'}, {'{{agency_legal_name}}'}, {'{{agency_voen}}'}, {'{{director_name}}'}, {'{{date}}'}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <button type="button" onClick={save} disabled={saving} className="btn btn-md btn-primary">{saving ? 'Saxlanılır…' : 'Yadda saxla'}</button>
              {msg && <span className={`text-sm ${msg.ok ? 'text-brand-700' : 'text-red-600'}`}>{msg.text}</span>}
            </div>
          </div>
        )}
      </SettingsRow>
    </div>
  );
}
