'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Icon from '@/app/components/Icon';
import PasswordInput from '@/app/components/PasswordInput';
import { createSupabaseBrowserClient } from '@/lib/supabase-browser';
import LoadingOverlay from '@/app/_components/LoadingOverlay';
import { PLANS, type PlanTier } from '@/lib/planConfig';

export default function RegisterPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <span className="inline-block w-8 h-8 border-4 border-white border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <RegisterForm />
    </Suspense>
  );
}

function normalizeWa(value: string): string {
  // Strip everything except digits and leading +
  const digits = value.replace(/\D/g, '');
  if (!digits) return value;
  // If starts with 994 (10+ digits), prefix with +
  if (digits.startsWith('994') && digits.length >= 12) return `+${digits}`;
  // If starts with 0 (Azerbaijani local), replace leading 0 with +994
  if (digits.startsWith('0') && digits.length === 10) return `+994${digits.slice(1)}`;
  // Otherwise return cleaned digits
  return value;
}

function RegisterForm() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const planFromUrl  = (searchParams.get('plan') ?? '') as PlanTier | '';
  const planInfo     = planFromUrl && planFromUrl in PLANS ? PLANS[planFromUrl as PlanTier] : null;
  // A manager invited by the owner: no agency of their own, just their name.
  // Whoever signs up without this link registers the agency and is its owner (rəhbər).
  const isInvite     = searchParams.get('invite') === '1';

  const [email,      setEmail]      = useState('');
  const [password,   setPassword]   = useState('');
  const [password2,  setPassword2]  = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [whatsapp,   setWhatsapp]   = useState('');
  const [error,      setError]      = useState('');
  const [loading,    setLoading]    = useState(false);
  const [success,    setSuccess]    = useState(false);
  const [checkEmail, setCheckEmail] = useState(false);
  const [resendIn,   setResendIn]   = useState(0);
  const [resendMsg,  setResendMsg]  = useState('');

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  async function resendConfirm() {
    setResendMsg('');
    const supabase = createSupabaseBrowserClient();
    const { error: e } = await supabase.auth.resend({ type: 'signup', email: email.trim().toLowerCase() });
    if (e) setResendMsg(/rate|seconds/i.test(e.message) ? 'Bir az gözləyin və yenidən cəhd edin.' : 'Link göndərilmədi. Yenidən cəhd edin.');
    else   setResendMsg('Yeni link göndərildi.');
    setResendIn(60);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (!agencyName.trim()) {
      setError(isInvite ? 'Adınızı yazın' : 'Agentlik adı tələb olunur');
      setLoading(false);
      return;
    }
    if (!whatsapp.trim()) {
      setError('WhatsApp nömrəsi tələb olunur');
      setLoading(false);
      return;
    }
    if (password.length < 6) {
      setError('Şifrə ən azı 6 simvol olmalıdır');
      setLoading(false);
      return;
    }
    if (password !== password2) {
      setError('Şifrələr eyni deyil. Yenidən yazın.');
      setLoading(false);
      return;
    }

    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: authError } = await supabase.auth.signUp({
        email:    email.trim().toLowerCase(),
        password,
        options: {
          // Kept on the user so /auth/confirm can fill the profile when
          // "Confirm email" is on and there is no session yet.
          data: isInvite ? {
            manager_name: agencyName.trim(),
            whatsapp:     normalizeWa(whatsapp),
          } : {
            agency_name: agencyName.trim(),
            whatsapp:    normalizeWa(whatsapp),
            // Read by the handle_new_user trigger (v16): the trial starts on this plan.
            plan_tier:   planInfo ? planFromUrl : 'growth',
          },
        },
      });
      if (authError) {
        const m = authError.message;
        if (/already registered|already exists/i.test(m)) setError('Bu email artıq qeydiyyatdadır. Daxil olun və ya şifrəni bərpa edin.');
        else if (/rate limit|seconds/i.test(m))          setError('Çox cəhd edildi. Bir neçə dəqiqə gözləyin.');
        else if (/invalid/i.test(m) && /email/i.test(m))  setError('Email ünvanı düzgün deyil.');
        else if (/password/i.test(m))                     setError('Şifrə tələblərə uyğun deyil (ən azı 6 simvol).');
        else                                              setError('Qeydiyyat alınmadı. Yenidən cəhd edin.');
        return;
      }
      // Supabase returns a user with no identities for an e-mail that is already taken.
      if (data.user && data.user.identities?.length === 0) {
        setError('Bu email artıq qeydiyyatdadır. Daxil olun və ya şifrəni bərpa edin.');
        return;
      }
      // "Confirm email" is on: no session until the link is clicked.
      if (data.user && !data.session) {
        setCheckEmail(true);
        setResendIn(60);
        return;
      }
      if (data.user) {
        await fetch('/api/auth/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(isInvite
            ? { managerName: agencyName, whatsapp: normalizeWa(whatsapp) }
            : { agencyName, whatsapp: normalizeWa(whatsapp) }),
        });
      }
      setSuccess(true);
      router.push('/dashboard');
      router.refresh();
    } catch {
      setError('Xəta baş verdi. Yenidən cəhd edin.');
    } finally {
      setLoading(false);
    }
  }

  if (success) {
    return <LoadingOverlay message="Hesabınız hazırlanır..." />;
  }

  if (checkEmail) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="card p-8 w-full max-w-md text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-xl bg-ink">
            <span className="text-base font-bold text-white tracking-wide">TF</span>
          </div>
          <h1 className="text-xl font-semibold text-ink mt-4">Emailinizi təsdiqləyin</h1>
          <p className="text-slate-500 text-sm mt-2">
            <span className="font-medium text-ink">{email.trim().toLowerCase()}</span> ünvanına təsdiq linki göndərdik.
            Linkə klikləyin — hesabınız açılacaq. Spam qovluğunu da yoxlayın.
          </p>
          <div className="mt-6 flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={resendConfirm}
              disabled={resendIn > 0}
              className="btn btn-md btn-secondary"
            >
              {resendIn > 0 ? `Linki yenidən göndər (${resendIn})` : 'Linki yenidən göndər'}
            </button>
            {resendMsg && <p className="text-xs text-slate-500">{resendMsg}</p>}
            <Link href="/login" className="text-sm text-slate-500 hover:text-ink">Girişə qayıt</Link>
          </div>
        </div>
      </div>
    );
  }

  const inputCls = 'input h-11';

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 py-8">
      <div className="card p-8 w-full max-w-md">

        {/* Logo */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-xl bg-ink">
            <span className="text-base font-bold text-white tracking-wide">TF</span>
          </div>
          <h1 className="text-xl font-semibold text-ink mt-4">TourFlow</h1>
          <p className="text-slate-500 text-sm mt-1">
            {isInvite ? 'Agentliyinizin komandasına qoşulun' : 'Agentlik hesabınızı yaradın'}
          </p>
        </div>

        {/* Selected plan badge */}
        {isInvite && (
          <div className="mb-5 flex items-start gap-2.5 bg-brand-50 border border-brand-200 rounded-lg px-3.5 py-2.5">
            <Icon name="users" className="w-4 h-4 text-brand-700 flex-shrink-0 mt-px" />
            <p className="text-ink text-xs leading-relaxed">
              Rəhbərin dəvət etdiyi e-poçtla qeydiyyatdan keçin — hesabınız avtomatik agentliyin komandasına qoşulacaq.
            </p>
          </div>
        )}

        {!isInvite && planInfo && (
          <div className="mb-5 flex items-center gap-2.5 bg-brand-50 border border-brand-200 rounded-lg px-3.5 py-2.5">
            <Icon name="check" className="w-4 h-4 text-brand-700 flex-shrink-0" strokeWidth={2.25} />
            <div>
              <p className="text-ink text-xs font-medium">{planInfo.name} planı seçildi</p>
              <p className="text-slate-500 text-xs">14 günlük pulsuz sınaq daxildir</p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">

          {/* Account info */}
          <div className="space-y-3">
            <p className="section-title">
              Hesab məlumatları
            </p>
            <div>
              <label className="label">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="agentlik@gmail.com"
                className={inputCls}
              />
            </div>
            <div>
              <label className="label">
                Şifrə
              </label>
              <PasswordInput
                value={password}
                onChange={setPassword}
                placeholder="Ən azı 6 simvol"
                autoComplete="new-password"
              />
            </div>
            <div>
              <label className="label">
                Şifrəni təkrarlayın
              </label>
              <PasswordInput
                value={password2}
                onChange={setPassword2}
                placeholder="Eyni şifrəni yazın"
                autoComplete="new-password"
              />
              {password2 && password !== password2 && (
                <p className="text-xs text-red-600 mt-1">Şifrələr eyni deyil</p>
              )}
            </div>
          </div>

          {/* Agency info */}
          <div className="space-y-3">
            <p className="section-title">
              {isInvite ? 'Sizin məlumatlarınız' : 'Agentlik məlumatları'}
            </p>
            <div>
              <label className="label">
                {isInvite ? 'Adınız və soyadınız' : 'Agentlik adı'}
              </label>
              <input
                type="text"
                required
                value={agencyName}
                onChange={e => setAgencyName(e.target.value)}
                placeholder={isInvite ? 'Lalə Məmmədova' : 'Sunrise Travel'}
                className={inputCls}
              />
            </div>
            <div>
              <label className="label">
                WhatsApp nömrəsi
              </label>
              <input
                type="tel"
                required
                value={whatsapp}
                onChange={e => setWhatsapp(e.target.value)}
                onBlur={e => setWhatsapp(normalizeWa(e.target.value))}
                placeholder="+99450XXXXXXX"
                className={inputCls}
              />
              <p className="text-slate-500 text-xs mt-1.5">Müştərilər sizə bu nömrə ilə yazacaq</p>
            </div>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 text-sm">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="btn btn-lg btn-primary w-full"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <span className="inline-block w-4 h-4 border-2 border-white/60 border-t-white rounded-full animate-spin" />
                Hesab yaradılır…
              </span>
            ) : (
              'Hesab yarat'
            )}
          </button>
        </form>

        <p className="text-center text-xs text-slate-500 mt-4 leading-relaxed">
          Hesab yaratmaqla <Link href="/terms" className="text-ink hover:underline">İstifadə şərtlərini</Link> və{' '}
          <Link href="/privacy" className="text-ink hover:underline">Məxfilik siyasətini</Link> qəbul edirsiniz.
        </p>

        <p className="text-center text-sm text-slate-500 mt-4">
          Artıq hesabınız var?{' '}
          <Link href="/login" className="text-brand-700 font-medium hover:underline">
            Daxil olun
          </Link>
        </p>
      </div>
    </div>
  );
}
