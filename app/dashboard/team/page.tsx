'use client';

import { useState, useEffect } from 'react';
import Icon from '@/app/components/Icon';
import { PageTitle } from '@/app/components/AppHeader';
import type { PlanTier } from '@/lib/planConfig';
import { SUPPORT_WA } from '@/lib/contact';

interface TeamMember {
  id: string;
  invited_email: string;
  display_name: string | null;
  role: 'owner' | 'agent';
  status: 'active' | 'invited';
  created_at: string;
  member_user_id?: string | null;
}

interface PlanStatus {
  tier: PlanTier;
  memberLimit: number | null;
}

export default function TeamPage() {
  const [members,    setMembers]    = useState<TeamMember[]>([]);
  const [loading,    setLoading]    = useState(true);
  const [planStatus, setPlanStatus] = useState<PlanStatus | null>(null);
  const [invEmail,   setInvEmail]   = useState('');
  const [invName,    setInvName]    = useState('');
  const [inviting,   setInviting]   = useState(false);
  const [error,      setError]      = useState('');
  const [success,    setSuccess]    = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    loadMembers();
    fetch('/api/plan-status')
      .then(r => r.json())
      .then(d => setPlanStatus({ tier: d.tier, memberLimit: d.memberLimit }))
      .catch(() => {});
  }, []);

  async function loadMembers() {
    setLoading(true);
    const res = await fetch('/api/team');
    if (res.ok) setMembers(await res.json());
    setLoading(false);
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const email = invEmail.trim();
    if (!email) return;
    setInviting(true);
    setError('');
    setSuccess('');
    setInviteLink(null);

    const res = await fetch('/api/team', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ email, displayName: invName.trim() }),
    });

    if (res.ok) {
      const d = await res.json().catch(() => ({}));
      if (d.inviteSent && d.inviteExisting) setSuccess(`${email} ilə TourFlow hesabı artıq var — ona giriş linki göndərildi. Linklə daxil olan kimi komandanıza qoşulacaq.`);
      else if (d.inviteSent) setSuccess(`${email} ünvanına dəvət məktubu göndərildi.`);
      else { setError(d.emailError ? `${email} komandaya əlavə edildi, amma ${d.emailError.charAt(0).toLowerCase()}${d.emailError.slice(1)}` : `${email} komandaya əlavə edildi, amma məktub göndərilmədi.`); setInviteLink(d.inviteLink ?? null); }
      setInvEmail('');
      setInvName('');
      loadMembers();
    } else {
      const d = await res.json().catch(() => ({}));
      setError(d.error || 'Əlavə etmək alınmadı.');
    }
    setInviting(false);
  }

  const [resendingId, setResendingId] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  async function handleResend(id: string, email: string) {
    setResendingId(id); setError(''); setSuccess(''); setInviteLink(null);
    const res = await fetch(`/api/team/${id}`, { method: 'POST' });
    const d = await res.json().catch(() => ({}));
    if (res.ok) setSuccess(d.existing
      ? `${email} ünvanına giriş linki göndərildi. Linklə daxil olan kimi komandanıza qoşulacaq.`
      : `${email} ünvanına dəvət yenidən göndərildi.`);
    else { setError(d.error || 'Göndərilmədi.'); setInviteLink(d.inviteLink ?? null); }
    setResendingId(null);
  }

  async function handleDelete(id: string, email: string, memberUserId: string | null) {
    if (!confirm(`"${email}" üzvünü komandadan çıxarmaq istəyirsiniz?`)) return;
    setDeletingId(id);
    setError(''); setSuccess('');
    // The server returns the manager's clients to the owner
    const res = await fetch(`/api/team/${id}`, { method: 'DELETE' });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setMembers(prev => prev.filter(m => m.id !== id));
      setSuccess(memberUserId && d.clientsReturned
        ? `${email} komandadan çıxarıldı. Onun ${d.clientsReturned} müştərisi sizin üzərinizə keçdi.`
        : `${email} komandadan çıxarıldı.`);
    } else {
      setError(d.error || 'Silmək alınmadı.');
    }
    setDeletingId(null);
  }

  // Hand all of one manager's clients to someone else (owner-only page and API)
  const [moveFrom, setMoveFrom] = useState<TeamMember | null>(null);
  const [moveTo,   setMoveTo]   = useState('');
  const [moving,   setMoving]   = useState(false);
  const [moveErr,  setMoveErr]  = useState('');
  const nameOfMember = (m: TeamMember) => m.display_name || m.invited_email;

  async function handleMove() {
    if (!moveFrom?.member_user_id || !moveTo) return;
    setMoving(true); setMoveErr('');
    const res = await fetch('/api/clients/reassign', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ fromManagerId: moveFrom.member_user_id, toManagerId: moveTo === 'me' ? null : moveTo }),
    });
    const d = await res.json().catch(() => ({}));
    setMoving(false);
    if (!res.ok) { setMoveErr(d.error || 'Alınmadı. Bir az sonra yenidən cəhd edin.'); return; }
    const target = moveTo === 'me' ? 'sizin üzərinizə' : `${nameOfMember(members.find(x => x.member_user_id === moveTo)!)} adına`;
    setError('');
    setSuccess(d.moved
      ? `${nameOfMember(moveFrom)}: ${d.moved} müştəri ${target} keçdi. Onların əvvəlki təklifləri yeni menecerə də görünür.`
      : `${nameOfMember(moveFrom)} adına müştəri yoxdur.`);
    setMoveFrom(null);
  }

  const activeCount     = members.filter(m => m.status === 'active').length;
  const invitedCount    = members.filter(m => m.status === 'invited').length;
  const totalWithOwner  = members.length + 1; // +1 for owner
  const memberLimit     = planStatus?.memberLimit ?? null;
  const atLimit         = memberLimit !== null && totalWithOwner >= memberLimit;

  const waSupport = SUPPORT_WA;

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <PageTitle
        title="Komanda"
        subtitle={loading ? 'Yüklənir…' : (
          <>
            {activeCount} aktiv menecer
            {invitedCount > 0 && ` · ${invitedCount} dəvət gözləyir`}
            {memberLimit !== null && ` · ${Math.max(0, memberLimit - totalWithOwner)} boş yer`}
          </>
        )}
      />

      {/* ── Invite new member ─────────────────────────────────────────────── */}
      <section className="card p-5">
        <h2 className="card-title">Menecer dəvət et</h2>
        <p className="text-xs text-slate-500 mt-1 mb-4">
          Dəvət məktubu e-poçta gedir; menecer şifrəsini təyin edib komandanıza qoşulur.
          {memberLimit !== null && ` Planınızda: siz + ${memberLimit - 1} menecer.`}
        </p>

        {atLimit && (
          <div className="mb-4 flex items-start gap-2.5 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
            <Icon name="lock" className="w-4 h-4 text-slate-400 flex-shrink-0 mt-px" />
            <p>
              Planınızın komanda limiti dolub ({memberLimit} nəfər, rəhbər daxil).
              {waSupport && (
                <a
                  href={`https://wa.me/${waSupport.replace(/\D/g, '')}?text=${encodeURIComponent('Salam! TourFlow komanda limitini artırmaq üçün planımı yüksəltmək istəyirəm.')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-1 font-medium text-brand-700 hover:underline"
                >
                  Planı yüksəlt
                </a>
              )}
            </p>
          </div>
        )}

        <form onSubmit={handleInvite} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <div>
            <label className="label">E-poçt</label>
            <input
              type="email"
              value={invEmail}
              onChange={e => setInvEmail(e.target.value)}
              placeholder="menecer@agentlik.az"
              required
              className="input"
            />
          </div>
          <div>
            <label className="label">Ad (istəyə görə)</label>
            <input
              type="text"
              value={invName}
              onChange={e => setInvName(e.target.value)}
              placeholder="Əli Hüseynov"
              className="input"
            />
          </div>
          <button type="submit" disabled={inviting || atLimit} className="btn btn-md btn-primary">
            <Icon name="plus" className="w-4 h-4" strokeWidth={2} />
            {inviting ? 'Əlavə edilir…' : 'Dəvət et'}
          </button>
        </form>

        {error   && <p className="text-xs text-red-600 mt-3">{error}</p>}
        {inviteLink && (
          <div className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <input readOnly value={inviteLink} aria-label="Qoşulma linki" className="flex-1 min-w-0 bg-transparent text-xs text-slate-700 outline-none" onFocus={e => e.currentTarget.select()} />
            <button
              type="button"
              className="btn btn-sm btn-secondary flex-shrink-0"
              onClick={() => { navigator.clipboard?.writeText(inviteLink).then(() => { setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000); }).catch(() => {}); }}
            >
              {linkCopied ? 'Kopyalandı' : 'Kopyala'}
            </button>
          </div>
        )}
        {success && (
          <p className="text-xs text-brand-700 mt-3 inline-flex items-center gap-1">
            <Icon name="check" className="w-3.5 h-3.5" />
            {success}
          </p>
        )}
      </section>

      {/* ── Members list ──────────────────────────────────────────────────── */}
      <section className="card">
        <div className="card-head">
          <h2 className="card-title">Komanda üzvləri</h2>
          {!loading && <span className="text-xs text-slate-500">{members.length}</span>}
        </div>

        {loading ? (
          <div className="p-5 space-y-3">
            {[1, 2].map(i => <div key={i} className="h-12 bg-slate-100 rounded-lg animate-pulse" />)}
          </div>
        ) : members.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <Icon name="users" className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-ink mt-4">Hələ komanda üzvü yoxdur</p>
            <p className="text-sm text-slate-500 mt-1">Yuxarıdan e-poçt ilə menecer dəvət edin.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {members.map(m => (
              <li key={m.id} className="px-4 sm:px-5 py-3.5 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 font-semibold text-sm flex items-center justify-center flex-shrink-0 uppercase">
                  {(m.display_name || m.invited_email).charAt(0)}
                </div>

                <div className="flex-1 min-w-0">
                  <p className="text-sm text-ink truncate">{m.display_name || m.invited_email}</p>
                  <p className="text-xs text-slate-500 truncate">
                    {m.display_name ? `${m.invited_email} · ` : ''}
                    {m.status === 'active' ? `${new Date(m.created_at).toLocaleDateString('az-AZ')} tarixindən` : 'Dəvət göndərilib'}
                  </p>
                </div>

                <span className={`status hidden sm:inline-flex ${m.status === 'active' ? 'status-sold' : 'status-waiting'}`}>
                  {m.status === 'active' ? 'Aktiv' : 'Dəvət edilib'}
                </span>

                <div className="flex items-center gap-2 flex-shrink-0">
                  {m.status === 'active' && m.member_user_id && (
                    <button
                      onClick={() => { setMoveFrom(m); setMoveTo(''); setMoveErr(''); }}
                      className="btn btn-sm btn-secondary"
                      title="Bu menecerin bütün müştərilərini başqasına ver"
                    >
                      <Icon name="users" className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Müştərilərini ver</span>
                    </button>
                  )}
                  {m.status !== 'active' && (
                        <button
                          onClick={() => handleResend(m.id, m.invited_email)}
                          disabled={resendingId === m.id}
                          className="btn btn-sm btn-secondary"
                          title="Dəvət məktubunu yenidən göndər"
                        >
                          <Icon name="mail" className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">{resendingId === m.id ? 'Göndərilir…' : 'Yenidən göndər'}</span>
                        </button>
                  )}
                  <button
                    onClick={() => handleDelete(m.id, m.invited_email, m.member_user_id ?? null)}
                    disabled={deletingId === m.id}
                    className="btn btn-sm btn-ghost px-2 hover:text-red-600 hover:bg-red-50"
                    title="Komandadan çıxar"
                    aria-label="Komandadan çıxar"
                  >
                    {deletingId === m.id ? '…' : <Icon name="x" className="w-4 h-4" />}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ── How it works ──────────────────────────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white/60 p-5">
        <p className="text-xs font-medium text-ink flex items-center gap-1.5 mb-2">
          <Icon name="info" className="w-4 h-4 text-slate-400" />
          Necə işləyir
        </p>
        <ul className="text-xs text-slate-600 space-y-1.5 pl-5 list-disc marker:text-slate-300">
          <li>Menecer məktubdakı düymə ilə şifrəsini təyin edir və komandanıza qoşulur. Məktub gəlməyibsə, “Spam” qovluğuna baxsın və ya “Yenidən göndər”i basın.</li>
          <li>Plan, komanda və hesabatlar yalnız sizdə (rəhbərdə) görünür; komandanın bütün təklifləri sizin paneldədir.</li>
          <li>Menecer yalnız öz təkliflərini və ona təyin olunan müştəriləri görür. Müştərini başqasına yalnız siz keçirə bilərsiniz; yeni menecer onun əvvəlki təkliflərini də görür.</li>
          <li>Bir telefon nömrəsinə bir müştəri kartı olur — kim əlavə etsə də, ümumi bazaya düşür.</li>
        </ul>
      </section>
      {moveFrom && (
        <div className="fixed inset-0 bg-ink/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center z-50 p-3 sm:p-4"
          onClick={e => { if (e.target === e.currentTarget && !moving) setMoveFrom(null); }}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-4 border border-slate-200 shadow-2xl">
            <div>
              <h2 className="font-semibold text-ink">Müştərilərini başqasına ver</h2>
              <p className="text-xs text-slate-500 mt-1">
                {nameOfMember(moveFrom)} adına olan bütün müştərilər seçdiyiniz şəxsə keçəcək.
                Əvvəlki təkliflər də onlara görünəcək.
              </p>
            </div>
            <select value={moveTo} onChange={e => setMoveTo(e.target.value)} className="input" aria-label="Kimə">
              <option value="">Kimə verilsin?</option>
              <option value="me">Özümə (rəhbər)</option>
              {members
                .filter(x => x.status === 'active' && x.member_user_id && x.id !== moveFrom.id)
                .map(x => <option key={x.id} value={x.member_user_id!}>{nameOfMember(x)}</option>)}
            </select>
            {moveErr && <p className="text-xs text-red-600">{moveErr}</p>}
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setMoveFrom(null)} disabled={moving} className="btn btn-md btn-ghost">Ləğv et</button>
              <button type="button" onClick={handleMove} disabled={moving || !moveTo} className="btn btn-md btn-primary">
                {moving ? 'Keçirilir…' : 'Keçir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
