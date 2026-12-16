import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { PLANS, type PlanTier } from '@/lib/planConfig';
import Icon, { type IconName } from '@/app/components/Icon';
import { CONTACT_EMAIL, formatWa, waLink } from '@/lib/contact';
import EnterpriseActions from '@/app/components/WhiteLabelPreview';
import ScreensTabs from '@/app/components/ScreensTabs';

export const metadata = {
  title: 'TourFlow — Tur agentlikləri üçün təklif və satış platforması',
  description:
    'Tur təklifini 2 dəqiqəyə hazırlayın, müştərinin baxdığını və seçdiyi oteli görün, müraciətləri menecerlər arasında bölün, sənədləri bir kliklə çıxarın. Azərbaycan tur agentlikləri üçün.',
};


const BEFORE: { icon: IconName; text: string }[] = [
  { icon: 'message', text: 'Müştəriyə WhatsApp-da 6–7 ayrı mesaj, foto və dağınıq qiymət göndərilir.' },
  { icon: 'eyeOff',  text: 'Müştərinin təklifə baxıb-baxmadığını bilmək olmur, təxminlə əlaqə saxlanılır.' },
  { icon: 'user',    text: 'Menecer işdən çıxanda bütün müştəri yazışmaları və tarixçə şəxsi telefonda qalır.' },
];

const AFTER: { icon: IconName; text: string }[] = [
  { icon: 'link',     text: 'Agentliyin loqosu ilə bir səliqəli link göndərilir, müştəri telefonda otelləri müqayisə edir.' },
  { icon: 'bell',     text: 'Müştəri təklifi açanda və ya otel seçəndə agentliyə dərhal bildiriş gəlir.' },
  { icon: 'building', text: 'Bütün təkliflər, qeydlər və müştəri tarixçəsi agentliyin vahid bazasında qalır.' },
];

const STEPS: { title: string; desc: string }[] = [
  { title: 'Təklifi 2 dəqiqəyə yığın',              desc: 'Kataloqdan otelləri seçin, tarix, qidalanma növü və qiymətləri əlavə edin və ya hazır şablondan istifadə edin.' },
  { title: 'WhatsApp ilə bir link göndərin',        desc: 'Müştəri heç bir proqram yükləmədən telefonunda fotoları, qidalanmanı və qiymətləri müqayisə edib otel seçir.' },
  { title: 'Bildiriş alın və sənədləri hazırlayın', desc: 'Müştəri otel seçən kimi bildiriş alın, xatırlatmalarla izləyin, müqavilə, qəbz və voucher PDF-lərini bir kliklə çıxarın.' },
];

const FEATURES: { icon: IconName; title: string; desc: string; wide?: boolean }[] = [
  { icon: 'link',     title: 'Təklif linki',        desc: 'Agentliyin loqosu ilə, telefonda rahat açılan səliqəli təklif səhifəsi.' },
  { icon: 'bell',     title: 'Baxış bildirişləri',  desc: 'Müştəri linki açanda və ya otel seçəndə agentliyə dərhal bildiriş gəlir.' },
  { icon: 'calendar', title: 'Xatırlatmalar',       desc: 'Sistem menecerə müştəri ilə nə vaxt əlaqə saxlamaq lazım olduğunu “Bu gün” siyahısında xatırladır.' },
  { icon: 'file',     title: 'PDF sənədlər',        desc: 'Müqavilə, ödəniş qəbzi, voucher və viza sənədləri siyahısı bir kliklə PDF formatında hazırlanır.' },
  { icon: 'users',    title: 'Komanda idarəetməsi', desc: 'Rəhbər bütün komandanın təkliflərini izləyir, yeni sorğuları menecerlərə təyin edir, satışın harada və niyə itdiyini görür və PIN ilə qorunan paneldə menecerləri müqayisə edir.', wide: true },
];

const HERO_HOTELS = [
  { name: 'Rixos Premium Belek', meta: '5 ulduz · UAI', price: '2 450', selected: true,  tint: 'from-brand-700 to-brand-950' },
  { name: 'Voyage Belek Golf',   meta: '5 ulduz · UAI', price: '2 180', selected: false, tint: 'from-slate-600 to-ink' },
];

export default async function LandingPage() {
  // Signed-in users can still open the site; the nav then leads back to their panel.
  const { user } = await getAuth();
  const signedIn = !!user;

  // No online payment yet: enterprise and contact buttons open a WhatsApp chat with us
  const enterpriseWa = waLink('Salam! TourFlow Enterprise planı üçün fərdi təklif almaq istəyirəm.');
  const contactWa    = waLink('Salam! TourFlow haqqında sualım var.');
  const trialHref    = '/register';
  const planHref     = (tier: PlanTier) => `/register?plan=${tier}`;
  const ext          = { target: '_blank', rel: 'noopener noreferrer' } as const;

  return (
    <div className="min-h-screen bg-canvas text-ink">

      {/* ── Nav ─────────────────────────────────────────────────────────── */}
      <nav className="bg-ink sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 text-white">
            <span className="w-8 h-8 bg-white rounded-lg flex items-center justify-center text-[11px] font-bold text-ink tracking-wide">TF</span>
            <span className="font-semibold tracking-tight">TourFlow</span>
          </Link>
          <div className="hidden md:flex items-center gap-7 text-sm text-slate-300">
            <a href="#ferq" className="hover:text-white transition-colors">Əvvəl və sonra</a>
            <a href="#nece-isleyir" className="hover:text-white transition-colors">Necə işləyir</a>
            <a href="#imkanlar" className="hover:text-white transition-colors">İmkanlar</a>
            <a href="#qiymetler" className="hover:text-white transition-colors">Qiymətlər</a>
          </div>
          <div className="flex items-center gap-2">
            {signedIn ? (
              <Link href="/dashboard" className="btn btn-md btn-primary">Panelə keç</Link>
            ) : (
              <>
                <Link href="/login" className="btn btn-md text-slate-200 hover:text-white hover:bg-white/10">Daxil ol</Link>
                <Link href={trialHref} className="btn btn-md btn-primary">Pulsuz başla</Link>
              </>
            )}
          </div>
        </div>
      </nav>

      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <section className="px-5 pt-14 pb-16 sm:pt-20 sm:pb-24">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-2 gap-12 items-center">
          <div>
            <h1 className="text-4xl sm:text-5xl lg:text-[52px] font-semibold tracking-tight leading-[1.08]">
              Tur agentlikləri üçün təklif və satış platforması
            </h1>
            <p className="mt-6 text-lg text-slate-600 leading-relaxed max-w-xl">
              Menecerləriniz 2 dəqiqəyə otel təklifi hazırlayıb WhatsApp ilə bir səliqəli link göndərir.
              Müştəri proqram yükləmədən otelləri müqayisə edir, siz isə baxışı və seçimi dərhal görürsünüz.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link href={trialHref} className="btn btn-lg btn-dark">14 gün pulsuz sınayın</Link>
              <a href="#nece-isleyir" className="btn btn-lg btn-secondary">Necə işlədiyinə baxın</a>
            </div>
          </div>

          {/* Offer card mockup */}
          <div className="card-lg p-5 sm:p-6 shadow-lift">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg bg-ink text-white flex items-center justify-center text-xs font-bold flex-shrink-0">AT</span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-sm truncate">Atlas Travel Group</p>
                <p className="text-xs text-slate-500 truncate">Antalya · 14–21 iyun · 2 böyük</p>
              </div>
              <span className="status status-selected flex-shrink-0">Otel seçilib</span>
            </div>
            <div className="mt-5 grid grid-cols-2 gap-3">
              {HERO_HOTELS.map(h => (
                <div key={h.name} className={`rounded-xl border overflow-hidden ${h.selected ? 'border-brand-600 ring-1 ring-brand-600' : 'border-slate-200'}`}>
                  <div className={`h-24 sm:h-28 bg-gradient-to-br ${h.tint} flex items-center justify-center`}>
                    <Icon name="bed" className="w-7 h-7 text-white/60" />
                  </div>
                  <div className="p-3">
                    <p className="text-sm font-semibold leading-snug">{h.name}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{h.meta}</p>
                    <p className="mt-2 text-base font-semibold tnum">{h.price} ₼</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-success font-medium">
                <Icon name="bell" className="w-3.5 h-3.5" />Müştəri 2 dəqiqə əvvəl oteli seçdi
              </span>
              <span className="font-mono text-slate-500 hidden sm:inline">thetourflow.com/offer/482</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Before / after ──────────────────────────────────────────────── */}
      <section id="ferq" className="px-5 py-20 sm:py-24 bg-white">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Satış prosesində nə dəyişir?</h2>
          <p className="mt-3 text-slate-600">Dağınıq mesajlardan agentliyin vahid və nəzarət olunan bazasına keçid.</p>
          <div className="mt-10 grid md:grid-cols-2 gap-5">
            <div className="rounded-card bg-canvas border border-slate-200/70 p-6 sm:p-7">
              <p className="flex items-center gap-2.5 font-semibold text-slate-700">
                <span className="w-7 h-7 rounded-lg bg-white text-slate-500 flex items-center justify-center"><Icon name="x" className="w-4 h-4" /></span>
                Əvvəl
              </p>
              <ul className="mt-5 space-y-4">
                {BEFORE.map(b => (
                  <li key={b.text} className="flex gap-3 text-sm text-slate-600 leading-relaxed">
                    <Icon name={b.icon} className="w-4 h-4 mt-0.5 flex-shrink-0 text-slate-400" />{b.text}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-card bg-ink text-white p-6 sm:p-7 shadow-lift">
              <p className="flex items-center gap-2.5 font-semibold">
                <span className="w-7 h-7 rounded-lg bg-brand-600 flex items-center justify-center"><Icon name="check" className="w-4 h-4" strokeWidth={2.5} /></span>
                TourFlow ilə
              </p>
              <ul className="mt-5 space-y-4">
                {AFTER.map(a => (
                  <li key={a.text} className="flex gap-3 text-sm text-slate-200 leading-relaxed">
                    <Icon name={a.icon} className="w-4 h-4 mt-0.5 flex-shrink-0 text-brand-300" />{a.text}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ── How it works ────────────────────────────────────────────────── */}
      <section id="nece-isleyir" className="px-5 py-20 sm:py-24">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Necə işləyir?</h2>
          <p className="mt-3 text-slate-600">Sorğudan satışa qədər üç aydın addım.</p>
          <div className="mt-10 grid md:grid-cols-3 gap-5">
            {STEPS.map((st, i) => (
              <div key={st.title} className="card-lg p-6">
                <span className="w-8 h-8 rounded-lg bg-brand-100 text-brand-600 flex items-center justify-center text-sm font-semibold">{i + 1}</span>
                <h3 className="mt-4 font-semibold">{st.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{st.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Features ────────────────────────────────────────────────────── */}
      <section id="imkanlar" className="px-5 py-20 sm:py-24 bg-white">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Əsas imkanlar</h2>
          <p className="mt-3 text-slate-600">Tur agentliyinin gündəlik satış işini sürətləndirən alətlər.</p>
          <div className="mt-10 grid md:grid-cols-3 gap-5">
            {FEATURES.map(f => (
              <div key={f.title} className={`rounded-card bg-canvas border border-slate-200/70 p-6 ${f.wide ? 'md:col-span-2' : ''}`}>
                <Icon name={f.icon} className="w-5 h-5 text-brand-600" />
                <h3 className="mt-4 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Real screenshots ────────────────────────────────────────────── */}
      <section id="platforma" className="px-5 py-20 sm:py-24">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Real platforma görüntüsü</h2>
          <p className="mt-3 text-slate-600 max-w-2xl mb-8">
            Rəhbər paneli, təkliflər, analitika, sənədlər və müştərinin telefonda açdığı səhifə.
          </p>
          <ScreensTabs />
        </div>
      </section>

      {/* ── Pricing ─────────────────────────────────────────────────────── */}
      <section id="qiymetler" className="px-5 py-20 sm:py-24 bg-white">
        <div className="max-w-6xl mx-auto">
          <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">Agentliyinizin ölçüsünə uyğun plan</h2>
          <p className="mt-3 text-slate-600 max-w-xl">
            Aylıq ödəniş, illik öhdəlik yoxdur. 14 gün seçdiyiniz planın bütün imkanları ilə pulsuz sınayın.
          </p>
          <div className="mt-10 grid sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
            {(Object.keys(PLANS) as PlanTier[]).map(tier => {
              const plan          = PLANS[tier];
              const isEnterprise  = tier === 'enterprise';
              const isHighlighted = plan.highlighted;

              return (
                <div
                  key={tier}
                  className={`relative rounded-card border p-6 flex flex-col bg-white shadow-card ${
                    isHighlighted ? 'border-brand-600 ring-1 ring-brand-600' : 'border-slate-200/70'
                  }`}
                >
                  {isHighlighted && (
                    <span className="absolute -top-3 left-6 pill pill-brand bg-brand-100">Ən çox seçilən</span>
                  )}

                  <h3 className="font-semibold">{plan.name}</h3>
                  <p className="text-slate-500 text-xs mt-1 leading-relaxed min-h-[32px]">{plan.tagline}</p>

                  <div className="mt-5">
                    {isEnterprise ? (
                      <p className="text-3xl font-semibold tracking-tight">Fərdi təklif</p>
                    ) : (
                      <p className="flex items-baseline gap-1">
                        <span className="text-3xl font-semibold tracking-tight tnum">{plan.price} ₼</span>
                        <span className="text-slate-500 text-sm">/ ay</span>
                      </p>
                    )}
                  </div>

                  {isEnterprise ? (
                    <EnterpriseActions contactHref={enterpriseWa} />
                  ) : (
                    <Link
                      href={planHref(tier)}
                      className={`btn btn-md w-full mt-5 ${isHighlighted ? 'btn-dark' : 'btn-secondary'}`}
                    >
                      Pulsuz sınağa başla
                    </Link>
                  )}
                  <p className="mt-2.5 flex items-center justify-center gap-1.5 text-xs text-slate-500 text-center">
                    <Icon name="check" className="w-3.5 h-3.5 flex-shrink-0 text-brand-600" strokeWidth={2.25} />
                    {isEnterprise ? '14 gün ödənişsiz · konsultasiya' : '14 gün ödənişsiz'}
                  </p>

                  <ul className="mt-6 pt-6 border-t border-slate-100 space-y-2.5 flex-1">
                    {plan.highlights.map(h => (
                      <li key={h} className="flex items-start gap-2">
                        <Icon name="check" className="w-4 h-4 mt-px flex-shrink-0 text-ink" strokeWidth={2} />
                        <span className="text-slate-600 text-[13px] leading-relaxed">{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────────────────────── */}
      <footer id="elaqe" className="bg-ink text-slate-400 px-5 py-10">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 bg-white rounded-md flex items-center justify-center text-[10px] font-bold text-ink">TF</span>
            <span className="text-sm font-semibold text-white">TourFlow</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <a href={contactWa} {...ext} className="hover:text-white transition-colors">WhatsApp: {formatWa()}</a>
            <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-white transition-colors">{CONTACT_EMAIL}</a>
            <Link href="/privacy" className="hover:text-white transition-colors">Məxfilik</Link>
            <Link href="/terms" className="hover:text-white transition-colors">Şərtlər</Link>
          </div>
        </div>
        <p className="max-w-6xl mx-auto mt-6 pt-6 border-t border-white/10 text-xs">
          © {new Date().getFullYear()} TourFlow · thetourflow.com · Bakı, Azərbaycan · Made by Kheyransa Huseynli
        </p>
      </footer>
    </div>
  );
}
