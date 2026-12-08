import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/auth';
import { supabase as adminClient } from '@/lib/supabase';
import { resolveAgency } from '@/lib/plan-server';
import { PLANS, type PlanTier } from '@/lib/planConfig';
import { accessState, azDate, hasAccess, type BillingProfile } from '@/lib/billing';
import { waLink } from '@/lib/contact';
import Icon from '@/app/components/Icon';
import LogoutButton from './LogoutButton';

export const metadata = { title: 'Ödəniş — TourFlow' };
export const dynamic  = 'force-dynamic';

type Row = BillingProfile & { agency_name: string | null; plan_tier: PlanTier | null };

export default async function BillingPage() {
  const { user } = await getAuth();
  if (!user) redirect('/login');

  const { agencyId, isOwner } = await resolveAgency(user.id);
  const [{ data: agency }, { data: me }] = await Promise.all([
    adminClient.from('agency_profiles')
      .select('agency_name, plan_tier, subscription_status, trial_ends_at, paid_until, is_admin')
      .eq('id', agencyId).maybeSingle<Row>(),
    adminClient.from('agency_profiles').select('is_admin').eq('id', user.id).maybeSingle<{ is_admin: boolean | null }>(),
  ]);
  if (me?.is_admin || hasAccess(agency ?? null)) redirect('/dashboard');

  const state = accessState(agency ?? null);
  const plan  = PLANS[agency?.plan_tier && agency.plan_tier in PLANS ? agency.plan_tier : 'growth'];
  const name  = agency?.agency_name?.trim() || 'Agentlik';

  const title =
    state === 'trial_ended' ? '14 günlük pulsuz sınaq başa çatdı'
    : state === 'payment_due' ? 'Aylıq ödəniş vaxtı keçib'
    : 'Hesab dayandırılıb';
  const detail =
    state === 'trial_ended' ? `Sınaq ${azDate(agency?.trial_ends_at ?? null)} tarixində bitdi.`
    : state === 'payment_due' ? `Son ödəniş ${azDate(agency?.paid_until ?? null)} tarixinədək keçərli idi.`
    : 'Hesaba giriş hazırda bağlıdır.';

  const priceText = plan.price != null ? `${plan.price} ₼ / ay` : 'fərdi qiymət';
  const payWa = waLink(`Salam! "${name}" agentliyi üçün TourFlow ${plan.name} planının ödənişini etmək istəyirəm.`);

  return (
    <main className="min-h-screen bg-slate-50 flex items-center justify-center px-5 py-12">
      <div className="w-full max-w-md card p-6 sm:p-8">
        <span className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
          <Icon name="lock" className="w-5 h-5" />
        </span>
        <h1 className="mt-4 text-xl font-semibold text-ink">{title}</h1>
        <p className="mt-1.5 text-sm text-slate-600">{detail}</p>

        {isOwner ? (
          <>
            <p className="mt-4 text-sm text-slate-600 leading-relaxed">
              TourFlow-dan istifadəyə davam etmək üçün planınızın aylıq ödənişini edin. Ödəniş təsdiqlənən kimi
              hesabınız, müştəriləriniz və təklifləriniz olduğu kimi açılır — heç nə silinmir.
            </p>
            <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">Plan</p>
                <p className="font-semibold text-ink">{plan.name}</p>
              </div>
              <p className="font-semibold text-ink tabular-nums">{priceText}</p>
            </div>
            <p className="mt-2 text-xs text-slate-500">Ödəniş hər ay eyni gündə edilir. Planı dəyişmək istəsəniz, yazın.</p>
            <a href={payWa} target="_blank" rel="noopener noreferrer" className="btn btn-lg btn-wa w-full mt-5">
              <Icon name="message" className="w-4 h-4" />
              Ödəniş üçün WhatsApp-la yazın
            </a>
          </>
        ) : (
          <p className="mt-4 text-sm text-slate-600 leading-relaxed">
            {name} agentliyinin TourFlow hesabı hazırda aktiv deyil. Giriş agentlik rəhbəri ödənişi etdikdən sonra açılacaq.
          </p>
        )}

        <div className="mt-3">
          <LogoutButton />
        </div>
      </div>
    </main>
  );
}
