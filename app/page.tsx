import Link from 'next/link';
import { getAuth } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { PLANS, type PlanTier } from '@/lib/planConfig';
import Icon, { type IconName } from '@/app/components/Icon';
import { CONTACT_EMAIL, formatWa, waLink } from '@/lib/contact';
import EnterpriseActions from '@/app/components/WhiteLabelPreview';

export const metadata = {
  title: 'TourFlow — Tur agentlikləri üçün təklif və satış platforması',
  description:
    'Tur təklifini 2 dəqiqəyə hazırlayın, müştərinin baxdığını və seçdiyi oteli görün, müraciətləri menecerlər arasında bölün, sənədləri bir kliklə çıxarın. Azərbaycan tur agentlikləri üçün.',
};


const PAINS: { icon: IconName; title: string; desc: string }[] = [
  { icon: 'eye',     title: '“Baxaram, sizə yazaram”',              desc: 'Təklif göndərilir, amma müştərinin linki açıb-açmadığı və hansı otellə maraqlandığı qaranlıq qalır.' },
  { icon: 'message', title: 'Hər dəfə sıfırdan yığılan mesajlar',   desc: 'Otel, tarix, qidalanma və qiyməti ayrı-ayrı mesajlara və şəkillərə yığmaq menecerin vaxtını alır.' },
  { icon: 'users',   title: 'Müraciət gəlir, izi itir',             desc: 'Kimin hansı müştəriyə cavab verdiyi, kimin gecikdiyi vaxtında görünmür; əlaqə şifahi qalır.' },
  { icon: 'file',    title: 'Sənədlər əllə yığılır',                desc: 'Satış bağlandıqdan sonra müqavilə, voucher və ödəniş qəbzi hələ də vaxt aparır.' },
];

const COMPARE: { before: string; after: string }[] = [
  { before: 'Otel, qiymət, şəkil — 6–7 ayrı mesaj',              after: 'Agentliyin loqosu ilə tək, səliqəli təklif linki' },
  { before: 'Müştəri baxdımı — təxmin edirsiniz',                after: 'Baxan kimi bildiriş: “Leyla xanım təklifə baxdı”' },
  { before: '“Bahadır” deyib susur',                              after: 'Bir kliklə cavab verir, siz dərhal ucuz variant göndərirsiniz' },
  { before: 'Müraciət şifahi ötürülür, unudulur',                 after: 'Rəhbər təyin edir, müştəri menecerin “Bu gün” siyahısına düşür' },
  { before: 'Tarixçə menecerin telefonunda qalır',                after: 'Təkliflər, qeydlər və tarixçə agentliyin bazasında' },
  { before: 'Menecer dəyişir — müştəri sıfırdan başlayır',        after: 'Müştəri əvvəlki təklifləri ilə birlikdə yeni menecerə keçir' },
  { before: 'Kimə nə vaxt zəng etmək yaddan çıxır',               after: 'Sistem xatırladır: cavab yoxdursa, təklifin müddəti bitirsə' },
  { before: 'Müqavilə və voucher Word-də əl ilə yazılır',         after: 'Müqavilə, qəbz, voucher, viza siyahısı — bir kliklə PDF' },
];

const STEPS: { n: string; icon: IconName; title: string; desc: string }[] = [
  { n: '01', icon: 'bed',  title: 'Otelləri seçin',              desc: 'Kataloqdan oteli seçin; ulduz, şəhər və qidalanma avtomatik dolur. Qiyməti və variantları əlavə edin.' },
  { n: '02', icon: 'send', title: 'WhatsApp-a göndərin',         desc: 'Agentliyinizin brendi və müştərinin adı ilə səliqəli təklif səhifəsi hazırdır, mesaj mətni avtomatik yazılır.' },
  { n: '03', icon: 'bell', title: 'Doğru anda əlaqə saxlayın',   desc: 'Müştəri təklifə baxanda və ya otel seçəndə dərhal bilin və gecikmədən geri dönün.' },
];

const DOC_CARDS: { icon: IconName; t: string; d: string }[] = [
  { icon: 'file',        t: 'Müqavilə',                d: 'Turist xidmətləri müqaviləsi — rekvizitlər, qiymət, avans, ləğvetmə şərtləri' },
  { icon: 'checkCircle', t: 'Ödəniş qəbzi',            d: 'Nağd, kart və ya köçürmə ilə qəbul edilən ödəniş üçün' },
  { icon: 'bed',         t: 'Voucher',                 d: 'Otelə qeydiyyat üçün: otel, tarixlər, otaq, qidalanma, qonaqlar' },
  { icon: 'globe',       t: 'Viza sənədləri siyahısı', d: 'Ölkəyə görə hazırlanmalı sənədlərin siyahısı' },
];

const ROLES: { icon: IconName; who: string; points: string[] }[] = [
  { icon: 'user',      who: 'Menecer üçün', points: ['Gününə “Bu gün” siyahısı ilə başlayır: yeni müştərilər və zənglər', 'Təklif 2 dəqiqəyə hazır, WhatsApp-a bir kliklə', 'Yalnız öz müştəriləri və təklifləri — artıq heç nə', 'Müqavilə, qəbz, voucher — bir kliklə PDF'] },
  { icon: 'briefcase', who: 'Rəhbər üçün',  points: ['Hər müraciəti istədiyi menecerə təyin edir', 'Bütün komandanın təklifləri, menecerə görə filtr', 'Satış harada itir — səbəbləri ilə', 'Menecerlərin müqayisəsi PIN ilə qorunan paneldə'] },
  { icon: 'heart',     who: 'Müştəri üçün', points: ['Proqram yükləmədən, telefonda açılır', 'Otelləri rahat müqayisə edir', 'Bəyəndiyini işarələyir, qeyd yazır', 'Bir kliklə cavab verir'] },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'Pulsuz sınağa necə başlayım?',          a: `“Pulsuz sınağa başla” düyməsinə basın və qeydiyyatdan keçin — hesabınızı bir neçə dəqiqəyə özünüz yaradırsınız. 14 gün seçdiyiniz planın bütün imkanları pulsuzdur. Sualınız olsa, WhatsApp-la yazın (${formatWa()}).` },
  { q: 'Ödənişi necə edirik?',                    a: `Sınaqdan sonra davam etmək istəsəniz, WhatsApp (${formatWa()}) və ya email (${CONTACT_EMAIL}) ilə əlaqə saxlayın — ödəniş qaydasını sizinlə birlikdə razılaşdırırıq. Ödəniş hər ay eyni gündə edilir. Sınaq bitəndə avtomatik ödəniş olmur: ödəniş təsdiqlənənə qədər hesaba giriş bağlı qalır, məlumatlarınız isə silinmir.` },
  { q: 'Müştəriləri menecerlər arasında necə bölürük?', a: 'Müraciət gələndə rəhbər “Müştəri təyin et” ilə onu istədiyi menecerə verir. Müştəri həmin an menecerin “Bu gün” siyahısında görünür, menecerə e-poçtla da xəbər gedir. Lazım olsa, müştərini və ya bir menecerin bütün müştərilərini başqasına keçirmək bir dəqiqəlik işdir — əvvəlki təkliflər də yeni menecerə görünür.' },
  { q: 'Menecerlər bir-birinin müştərilərini görür?', a: 'Xeyr. Menecer yalnız ona təyin olunan müştəriləri və öz təkliflərini görür. Analitika, komanda, plan və agentlik ayarları yalnız rəhbərdədir. Müştərini başqa menecerə də yalnız rəhbər verə bilər.' },
  { q: 'Məlumatlarımız təhlükəsizdir?',           a: 'Hər agentliyin datası ayrıdır və başqa agentlik onu görə bilməz. Şifrələr şifrələnmiş saxlanılır, rəhbər paneli ayrıca PIN ilə qorunur.' },
  { q: 'Mövcud müştəri bazamızı köçürmək olar?',  a: 'Bəli. Müştəriləri bir-bir və ya təklif göndərdikcə avtomatik əlavə edirsiniz. Böyük baza üçün bizimlə əlaqə saxlayın — köçürməyə kömək edirik.' },
];

export default async function LandingPage() {
  const { user } = await getAuth();
  if (user) redirect('/dashboard');

  // No online payment yet: every "start" button opens a WhatsApp chat with us
  const enterpriseWa = waLink('Salam! TourFlow Enterprise planı üçün fərdi təklif almaq istəyirəm.');
  const demoWa       = waLink('Salam! TourFlow-un 10 dəqiqəlik demosunu görmək istəyirəm.');
  const contactWa    = waLink('Salam! TourFlow haqqında sualım var.');
  const trialHref    = '/register';
  const planHref     = (tier: PlanTier) => `/register?plan=${tier}`;
  const ext          = { target: '_blank', rel: 'noopener noreferrer' } as const;

  return (
    <div className="min-h-screen bg-white text-ink">

      {/* ── Nav ─────────────────────────────────────────────────────────── */}
      <nav className="border-b border-slate-200 bg-white/90 backdrop-blur sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-5 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-8 h-8 bg-ink rounded-lg flex items-center justify-center text-[11px] font-bold text-white tracking-wide">TF</span>
            <span className="font-semibold tracking-tight">TourFlow</span>
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            <a href="#nece-isleyir" className="hidden md:inline-flex btn btn-md btn-ghost">Necə işləyir</a>
            <a href="#komanda" className="hidden lg:inline-flex btn btn-md btn-ghost">Komanda</a>
            <a href="#senedler" className="hidden lg:inline-flex btn btn-md btn-ghost">Sənədlər</a>
            <a href="#analitika" className="hidden xl:inline-flex btn btn-md btn-ghost">Analitika</a>
            <a href="#qiymetler" className="hidden sm:inline-flex btn btn-md btn-ghost">Qiymətlər</a>
            <Link href="/login" className="btn btn-md btn-ghost">Daxil ol</Link>
            <Link href={trialHref} className="btn btn-md btn-dark">Pulsuz başla</Link>
          </div>
        </div>
      </nav>

      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-slate-200">
        <div className="absolute inset-0 bg-[linear-gradient(to_bottom,#F8FAFC,#FFFFFF)]" aria-hidden="true" />
        <div className="relative max-w-6xl mx-auto px-5 pt-16 pb-16 sm:pt-24 sm:pb-24 grid lg:grid-cols-[1.05fr_1fr] gap-12 lg:gap-14 items-center">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 border border-slate-200 bg-white rounded-full px-3 py-1">
              <span className="w-1.5 h-1.5 rounded-full bg-brand-600" />
              Azərbaycan tur agentlikləri üçün
            </p>
            <h1 className="mt-6 text-4xl sm:text-5xl lg:text-[48px] font-semibold tracking-tight leading-[1.08]">
              WhatsApp-da itən sorğulara{' '}
              <span className="text-brand-700">və gecikən satışlara son.</span>
            </h1>
            <p className="mt-6 text-lg text-slate-600 leading-relaxed max-w-xl">
              Müştəriyə 2 dəqiqəyə səliqəli təklif göndərin, baxış anını görün, müraciətləri
              menecerlərə bölün və müqavilə ilə voucher-i bir kliklə hazırlayın.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link href={trialHref} className="btn btn-lg btn-primary">
                14 gün pulsuz sınayın
                <Icon name="chevron" className="w-4 h-4" strokeWidth={2} />
              </Link>
              <a href={demoWa} {...ext} className="btn btn-lg btn-secondary">
                10 dəqiqəlik demo istəyin
              </a>
            </div>
            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500">
              {['14 gün pulsuz', '2 dəqiqəyə qurulur', 'Müştəri proqram yükləmir'].map(t => (
                <li key={t} className="flex items-center gap-1.5">
                  <Icon name="check" className="w-3.5 h-3.5 text-brand-600" strokeWidth={2.25} />{t}
                </li>
              ))}
            </ul>
          </div>

          {/* Product preview: a real screenshot of the agency dashboard */}
          <div className="relative">
            <div className="absolute -top-5 -left-3 sm:-left-6 z-10 card px-3.5 py-2.5 flex items-center gap-2.5 shadow-[0_12px_30px_-12px_rgba(11,15,23,0.35)]">
              <span className="w-7 h-7 rounded-full bg-brand-600 text-white flex items-center justify-center">
                <Icon name="bell" className="w-3.5 h-3.5" />
              </span>
              <div>
                <p className="text-xs font-semibold">Zaur Məmmədov təklifə baxır</p>
                <p className="text-[11px] text-slate-500">Maldiv adaları · indi</p>
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-[0_24px_60px_-20px_rgba(11,15,23,0.3)]">
              <div className="h-8 bg-slate-100 border-b border-slate-200 flex items-center gap-1.5 px-3" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
                <span className="w-2.5 h-2.5 rounded-full bg-slate-300" />
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/screens/dashboard.jpg" width={1600} height={1000} alt="TourFlow paneli: təkliflər, baxışlar və müştəri reaksiyaları" className="w-full h-auto block" />
            </div>
          </div>
        </div>
      </section>

      {/* ── Pains ───────────────────────────────────────────────────────── */}
      <section className="py-20 sm:py-24 px-5">
        <div className="max-w-6xl mx-auto">
          <p className="section-title">Tanış gəlir?</p>
          <h2 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight max-w-2xl">
            Satışlar zəif təklifdən yox, cavabsız qalan müştəridən itir
          </h2>
          <p className="mt-3 text-slate-600 max-w-2xl leading-relaxed">
            Reklama büdcə ayrılır, amma sorğular mesajlarda itəndə və təklifdən sonra nə baş verdiyi
            görünməyəndə satış yarımçıq qalır.
          </p>
          <div className="mt-12 grid sm:grid-cols-2 gap-4">
            {PAINS.map(p => (
              <div key={p.title} className="rounded-xl border border-slate-200 p-6 flex gap-4">
                <span className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center flex-shrink-0">
                  <Icon name={p.icon} className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-semibold">{p.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{p.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ────────────────────────────────────────────────── */}
      <section id="nece-isleyir" className="py-20 sm:py-24 px-5 bg-slate-50 border-y border-slate-200">
        <div className="max-w-6xl mx-auto grid lg:grid-cols-[1fr_340px] gap-12 items-center">
          <div>
            <p className="section-title">Necə işləyir</p>
            <h2 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight max-w-xl">
              Üç addım. Excel, screenshot və uzun mesajlar olmadan.
            </h2>
            <p className="mt-3 text-slate-600 max-w-xl leading-relaxed">
              Menecer otelləri seçir, hazır təklif linkini WhatsApp-a göndərir və müştərinin marağını real vaxtda izləyir.
            </p>
            <ol className="mt-8 space-y-6">
              {STEPS.map(s => (
                <li key={s.n} className="flex gap-4">
                  <span className="w-10 h-10 rounded-lg bg-ink text-white flex items-center justify-center flex-shrink-0">
                    <Icon name={s.icon} className="w-5 h-5" />
                  </span>
                  <div>
                    <h3 className="font-semibold"><span className="text-slate-400 tabular-nums mr-2">{s.n}</span>{s.title}</h3>
                    <p className="mt-1.5 text-sm text-slate-600 leading-relaxed max-w-lg">{s.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* What the customer sees — real screenshot */}
          <div className="mx-auto w-full max-w-[300px]">
            <div className="rounded-[2.2rem] border-[7px] border-ink bg-ink overflow-hidden shadow-[0_24px_60px_-20px_rgba(11,15,23,0.35)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/screens/phone-offer.jpg" width={750} height={1624} alt="Müştərinin telefonunda açılan TourFlow təklifi" className="w-full h-auto block rounded-[1.7rem]" />
            </div>
            <p className="mt-3 text-center text-xs text-slate-500">Müştərinin telefonunda belə görünür</p>
          </div>
        </div>
      </section>

      {/* ── Team: who does what ─────────────────────────────────────────── */}
      <section id="komanda" className="py-20 sm:py-24 px-5">
        <div className="max-w-6xl mx-auto">
          <p className="section-title">Komanda ilə iş</p>
          <h2 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight max-w-2xl">
            Hər müraciətin sahibi var. Heç biri arada qalmır.
          </h2>
          <p className="mt-3 text-slate-600 max-w-2xl leading-relaxed">
            Rəhbər müraciəti qəbul edib konkret menecerə təyin edir, menecer öz işinə fokuslanır,
            nəticələr isə bir ekranda toplanır.
          </p>
          <ol className="mt-12 grid md:grid-cols-3 gap-4">
            {[
              { n: '1', icon: 'inbox' as IconName,    t: 'Rəhbər müraciəti təyin edir', d: 'Zəng, Instagram və ya WhatsApp-dan gələn müraciət bir pəncərədə qeyd olunur və menecerə verilir. Təkrar nömrə dərhal tanınır.' },
              { n: '2', icon: 'bell' as IconName,     t: 'Menecer dərhal görür',          d: 'Yeni müştəri menecerin “Bu gün” siyahısının başında görünür, oradan birbaşa təklif hazırlamağa keçilir.' },
              { n: '3', icon: 'send' as IconName, t: 'Təklif WhatsApp-a gedir',       d: 'Müştəri məlumatları təklifə avtomatik keçir, link hazır mesajla birlikdə WhatsApp-a göndərilir.' },
            ].map(st => (
              <li key={st.n} className="card p-6">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-lg bg-ink text-white flex items-center justify-center flex-shrink-0">
                    <Icon name={st.icon} className="w-[18px] h-[18px]" />
                  </span>
                  <span className="text-xs font-semibold text-slate-400 tabular-nums">0{st.n}</span>
                </div>
                <h3 className="mt-4 font-semibold">{st.t}</h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{st.d}</p>
              </li>
            ))}
          </ol>
          <div className="mt-6 grid sm:grid-cols-3 gap-4">
            {[
              ['Hər kəs öz işini görür', 'Menecer yalnız öz müştərilərini və təkliflərini görür, rəhbər bütün komandanı izləyir.'],
              ['Müştəri itmir',          'Menecer dəyişəndə müştəri tarixçəsi ilə birlikdə bir kliklə başqa menecerə keçir.'],
              ['Ayrı-ayrı icazələr',      'Rəhbər paneli, analitika, plan və agentlik ayarları yalnız rəhbərə açıqdır.'],
            ].map(([t, d]) => (
              <div key={t} className="flex gap-3">
                <Icon name="check" className="w-4 h-4 mt-1 flex-shrink-0 text-brand-600" strokeWidth={2.25} />
                <div>
                  <p className="font-medium text-ink text-sm">{t}</p>
                  <p className="text-sm text-slate-500 mt-0.5">{d}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Before / after ──────────────────────────────────────────────── */}
      <section className="py-20 sm:py-24 px-5 bg-slate-50 border-y border-slate-200">
        <div className="max-w-6xl mx-auto">
          <p className="section-title">Fərq</p>
          <h2 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight max-w-2xl">
            Eyni müştəri, eyni otellər — fərqli nəticə
          </h2>
          <div className="mt-12 card overflow-hidden">
            <div className="grid grid-cols-2 bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wide">
              <p className="px-5 py-3 text-slate-500">Bu gün</p>
              <p className="px-5 py-3 text-brand-700 border-l border-slate-200">TourFlow ilə</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {COMPARE.map(c => (
                <li key={c.before} className="grid grid-cols-2 text-sm">
                  <p className="px-5 py-4 text-slate-500 flex gap-2.5">
                    <Icon name="x" className="w-4 h-4 mt-0.5 flex-shrink-0 text-slate-400" />{c.before}
                  </p>
                  <p className="px-5 py-4 text-ink border-l border-slate-100 flex gap-2.5">
                    <Icon name="check" className="w-4 h-4 mt-0.5 flex-shrink-0 text-brand-600" strokeWidth={2.25} />{c.after}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ── Documents: TourFlow's difference ─────────────────────────────── */}
      <section id="senedler" className="py-20 sm:py-24 px-5 bg-ink text-white overflow-hidden">
        <div className="max-w-6xl mx-auto">
          <div className="grid lg:grid-cols-[1fr_1fr] gap-12 lg:gap-16 items-center">
            <div>
              <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-wide text-[#9DB2F7] border border-white/15 rounded-full px-3 py-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#9DB2F7]" />
                TOURFLOW-UN FƏRQİ
              </p>
              <h2 className="mt-5 text-3xl sm:text-4xl font-semibold tracking-tight leading-[1.1]">
                Satış bağlandı?<br />
                <span className="text-[#9DB2F7]">Sənədlər artıq hazırdır.</span>
              </h2>
              <p className="mt-5 text-slate-300 leading-relaxed max-w-lg">
                Müştəri, tarix, otel və qiymət məlumatları təklifdən sənədlərə avtomatik keçir —
                eyni məlumatları yenidən yazmağa ehtiyac qalmır.
              </p>

              <ol className="mt-8 space-y-5">
                {[
                  { n: '1', t: 'Təklifin yanında “Sənədlər”i açın', d: 'Müqavilə, ödəniş qəbzi, voucher və ya viza sənədləri siyahısını seçin.' },
                  { n: '2', t: 'Çatışmayan detalları tamamlayın',   d: 'Yalnız avans, passport nömrəsi kimi son məlumatları yazın — qalanı təklifdən dolur.' },
                  { n: '3', t: 'PDF hazırdır — WhatsApp-a göndərin', d: 'Agentliyin loqosu, rekvizitləri və möhürü ilə PDF və paylaşım linki dərhal hazırdır.' },
                ].map(st => (
                  <li key={st.n} className="flex gap-4">
                    <span className="w-9 h-9 rounded-lg bg-white text-ink flex items-center justify-center text-sm font-bold flex-shrink-0">{st.n}</span>
                    <div>
                      <p className="font-semibold">{st.t}</p>
                      <p className="text-sm text-slate-400 mt-1">{st.d}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="mt-8 grid grid-cols-2 gap-3 max-w-md">
                <div className="rounded-xl border border-white/10 px-4 py-3">
                  <p className="text-xs text-slate-400">Word-də əl ilə</p>
                  <p className="text-lg font-semibold text-slate-300 line-through decoration-slate-500">20–30 dəqiqə</p>
                </div>
                <div className="rounded-xl bg-white/10 border border-white/15 px-4 py-3">
                  <p className="text-xs text-[#9DB2F7]">TourFlow ilə</p>
                  <p className="text-lg font-semibold">1–2 dəqiqə</p>
                </div>
              </div>
            </div>

            {/* Real generated documents */}
            <div className="relative h-[440px] sm:h-[520px]" aria-label="TourFlow ilə hazırlanmış sənəd nümunələri">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/screens/doc-contract.jpg" width={1131} height={1600} alt="TourFlow müqavilə nümunəsi" loading="lazy"
                className="absolute left-0 top-6 w-[58%] rounded-lg shadow-2xl -rotate-6 ring-1 ring-black/10" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/screens/doc-voucher.jpg" width={1131} height={1600} alt="TourFlow voucher nümunəsi" loading="lazy"
                className="absolute right-0 top-0 w-[58%] rounded-lg shadow-2xl rotate-3 ring-1 ring-black/10" />
              <div className="absolute left-1/2 -translate-x-1/2 bottom-0 bg-white text-ink rounded-xl px-4 py-3 shadow-2xl flex items-center gap-3 whitespace-nowrap">
                <span className="w-8 h-8 rounded-lg bg-brand-600 text-white flex items-center justify-center"><Icon name="file" className="w-4 h-4" /></span>
                <div>
                  <p className="text-sm font-semibold">Müqavilə hazırdır</p>
                  <p className="text-xs text-slate-500">PDF · loqo və möhürlə</p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-16 grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { img: 'doc-contract', t: 'Müqavilə',               d: 'Rekvizitlər, qiymət, avans, ləğvetmə şərtləri' },
              { img: 'doc-receipt',  t: 'Ödəniş qəbzi',           d: 'Nağd, kart və ya köçürmə' },
              { img: 'doc-voucher',  t: 'Voucher',                d: 'Otel, tarixlər, otaq, qonaqlar' },
              { img: 'doc-visa',     t: 'Viza sənədləri siyahısı', d: 'Ölkəyə görə yoxlama siyahısı' },
            ].map(d => (
              <div key={d.t} className="rounded-xl bg-white/5 border border-white/10 overflow-hidden">
                <div className="h-40 sm:h-48 overflow-hidden bg-white">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/screens/${d.img}.jpg`} width={1131} height={1600} alt={`${d.t} nümunəsi`} loading="lazy" className="w-full h-auto block" />
                </div>
                <div className="px-4 py-3">
                  <p className="font-semibold text-sm">{d.t}</p>
                  <p className="text-xs text-slate-400 mt-0.5">{d.d}</p>
                </div>
              </div>
            ))}
          </div>

          {/* What the documents page looks like — built in code, no version stamps */}
          <div className="mt-12 rounded-xl bg-white text-ink p-5 sm:p-8">
            <p className="text-lg font-semibold">Sənədlər</p>
            <p className="text-sm text-slate-500 mt-0.5">Leyla Həsənova · Antalya, Türkiyə · 14–21 iyun</p>
            <div className="mt-5 grid md:grid-cols-2 gap-4">
              {DOC_CARDS.map(d => (
                <div key={d.t} className="rounded-xl border border-slate-200 p-4 sm:p-5">
                  <div className="flex gap-3">
                    <span className="w-10 h-10 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center flex-shrink-0">
                      <Icon name={d.icon} className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold">{d.t}</p>
                      <p className="text-sm text-slate-500 mt-0.5">{d.d}</p>
                    </div>
                  </div>
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <Icon name="zap" className="w-3.5 h-3.5 text-brand-600" />
                    Avtomatik doldurulur · PDF sənəd və link
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2" aria-hidden="true">
                    <span className="btn btn-sm btn-secondary pointer-events-none"><Icon name="eye" className="w-3.5 h-3.5" />PDF</span>
                    <span className="btn btn-sm btn-secondary pointer-events-none"><Icon name="download" className="w-3.5 h-3.5" />Yüklə</span>
                    <span className="btn btn-sm btn-wa pointer-events-none"><Icon name="message" className="w-3.5 h-3.5" />WhatsApp ilə göndər</span>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-5 text-xs text-slate-500">“WhatsApp ilə göndər” müştəriyə 7 gün etibarlı PDF linki göndərir.</p>
          </div>
          <p className="mt-4 text-center text-xs text-slate-400">
            Dörd sənəd bütün planlarda var. Müqavilə mətnini agentlik özü redaktə edir.
          </p>
        </div>
      </section>

      {/* ── Analytics ─────────────────────────────────────────────────────── */}
      <section id="analitika" className="py-20 sm:py-24 px-5">
        <div className="max-w-6xl mx-auto">
          <div className="grid lg:grid-cols-[0.9fr_1.1fr] gap-10 lg:gap-14 items-start">
            <div className="lg:sticky lg:top-24">
              <p className="section-title">Analitika</p>
              <h2 className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight leading-[1.1]">
                Hisslə yox,<br /><span className="text-brand-700">rəqəmlərlə satın.</span>
              </h2>
              <p className="mt-5 text-slate-600 leading-relaxed">
                Hər göndərilən təklifin nəticəsi toplanır və aydın cavablara çevrilir: hansı kanal satır,
                hansı istiqamət asan gedir, müştəri harada itir və bu gün kimə zəng etmək lazımdır.
              </p>
              <ul className="mt-7 space-y-3">
                {[
                  ['Satış harada itir?',        'Açılmayıb, cavabsız, “bahadır” — hər səbəb üçün nə etmək lazımdır'],
                  ['Hansı kanal satır?',         'Instagram, WhatsApp, tövsiyə — reklam büdcəsini düzgün bölün'],
                  ['Hansı qiymət satılır?',      'Qiymət aralığına və istiqamətə görə dönüşüm'],
                  ['Nə vaxt göndərmək lazımdır?', 'Müştərilərin təklifi ən çox açdığı saat və gün'],
                  ['Avtomatik nəticələr',        'Rəqəmlərdən çıxan qısa, aydın tövsiyələr — hər gün'],
                ].map(([t, d]) => (
                  <li key={t} className="flex gap-3">
                    <Icon name="check" className="w-4 h-4 mt-1 flex-shrink-0 text-brand-600" strokeWidth={2.25} />
                    <div>
                      <p className="font-medium text-ink">{t}</p>
                      <p className="text-sm text-slate-500">{d}</p>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mt-6 text-xs text-slate-500">Rəhbər bütün komandanın, menecer öz nəticələrini görür.</p>
            </div>

            <div className="space-y-4">
              {[
                { src: 'analytics-top',      w: 1420, h: 415, alt: 'TourFlow analitikası: əsas göstəricilər və avtomatik nəticələr' },
                { src: 'analytics-losses',   w: 1420, h: 612, alt: 'Satış hunisi və satışın itdiyi yerlər' },
                { src: 'analytics-channels', w: 1420, h: 405, alt: 'Müraciət kanalları üzrə dönüşüm' },
              ].map(img => (
                <div key={img.src} className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-[0_20px_50px_-28px_rgba(11,15,23,0.35)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/screens/${img.src}.jpg`} width={img.w} height={img.h} alt={img.alt} loading="lazy" className="w-full h-auto block" />
                </div>
              ))}
              <p className="text-center text-xs text-slate-500">Nümunə data ilə real panel görüntüsü</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── By role ─────────────────────────────────────────────────────── */}
      <section id="imkanlar" className="py-20 sm:py-24 px-5 bg-slate-50 border-y border-slate-200">
        <div className="max-w-6xl mx-auto">
          <p className="section-title">Hər kəs üçün</p>
          <h2 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight max-w-2xl">
            Menecer daha tez satır, rəhbər hər şeyi görür, müştəri rahat seçir
          </h2>
          <div className="mt-12 grid md:grid-cols-3 gap-4">
            {ROLES.map(r => (
              <div key={r.who} className="card p-6">
                <span className="w-9 h-9 rounded-lg bg-brand-50 text-brand-700 flex items-center justify-center">
                  <Icon name={r.icon} className="w-[18px] h-[18px]" />
                </span>
                <h3 className="mt-4 font-semibold">{r.who}</h3>
                <ul className="mt-3 space-y-2">
                  {r.points.map(pt => (
                    <li key={pt} className="flex items-start gap-2 text-sm text-slate-600">
                      <Icon name="check" className="w-4 h-4 mt-0.5 flex-shrink-0 text-ink" strokeWidth={2} />{pt}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-12 rounded-xl border border-slate-200 bg-white overflow-hidden shadow-[0_24px_60px_-24px_rgba(11,15,23,0.25)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/screens/owner-panel.jpg" width={1600} height={790} alt="Rəhbər paneli: menecerlərin nəticələrinin müqayisəsi" className="w-full h-auto block" loading="lazy" />
          </div>
          <p className="mt-3 text-center text-xs text-slate-500">Rəhbər paneli — menecerlərin nəticələri bir ekranda</p>
        </div>
      </section>

      {/* ── Pricing ─────────────────────────────────────────────────────── */}
      <section id="qiymetler" className="py-20 sm:py-24 px-5">
        <div className="max-w-6xl mx-auto">
          <div className="max-w-xl">
            <p className="section-title">Qiymətlər</p>
            <h2 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight">
              Agentliyinizin ölçüsünə uyğun plan
            </h2>
            <p className="mt-3 text-slate-600">
              Aylıq ödəniş, illik öhdəlik yoxdur. Hesabı özünüz yaradın və 14 gün seçdiyiniz planın bütün imkanları ilə pulsuz sınayın. Ödəniş və suallar üçün istəsəniz WhatsApp-la yaza bilərsiniz.
            </p>
          </div>

          <div className="mt-12 grid sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
            {(Object.keys(PLANS) as PlanTier[]).map(tier => {
              const plan          = PLANS[tier];
              const isEnterprise  = tier === 'enterprise';
              const isHighlighted = plan.highlighted;

              return (
                <div
                  key={tier}
                  className={`relative rounded-xl border p-6 flex flex-col bg-white ${
                    isHighlighted ? 'border-ink ring-1 ring-ink' : 'border-slate-200'
                  }`}
                >
                  {isHighlighted && (
                    <span className="absolute -top-3 left-6 pill pill-strong">Ən çox seçilən</span>
                  )}

                  <h3 className="font-semibold">{plan.name}</h3>
                  <p className="text-slate-500 text-xs mt-1 leading-relaxed min-h-[32px]">{plan.tagline}</p>

                  <div className="mt-5">
                    {isEnterprise ? (
                      <p className="text-3xl font-semibold tracking-tight">Fərdi təklif</p>
                    ) : (
                      <p className="flex items-baseline gap-1">
                        <span className="text-3xl font-semibold tracking-tight">{plan.price} ₼</span>
                        <span className="text-slate-500 text-sm">/ ay</span>
                      </p>
                    )}
                  </div>

                  {isEnterprise ? (
                    <EnterpriseActions contactHref={enterpriseWa} />
                  ) : (
                    <Link
                      href={planHref(tier)}
                      className={`btn btn-md w-full mt-5 ${isHighlighted ? 'btn-primary' : 'btn-dark'}`}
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

      {/* ── FAQ ─────────────────────────────────────────────────────────── */}
      <section className="px-5 pb-20 sm:pb-24">
        <div className="max-w-3xl mx-auto">
          <p className="section-title text-center">Suallar</p>
          <h2 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-center">Tez-tez soruşulanlar</h2>
          <div className="mt-10 divide-y divide-slate-200 border-y border-slate-200">
            {FAQ.map(f => (
              <details key={f.q} className="group py-4">
                <summary className="flex items-center justify-between gap-4 cursor-pointer list-none font-medium">
                  {f.q}
                  <Icon name="down" className="w-4 h-4 text-slate-400 transition-transform group-open:rotate-180 flex-shrink-0" />
                </summary>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ── CTA ─────────────────────────────────────────────────────────── */}
      <section className="px-5 pb-20 sm:pb-24">
        <div className="max-w-6xl mx-auto rounded-2xl bg-ink text-white px-6 py-14 sm:px-14 sm:py-16 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
          <div className="max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight">
              Növbəti müştərini itirməyin.
            </h2>
            <p className="mt-3 text-slate-400 leading-relaxed">
              İlk təklifinizi bu gün göndərin — müştəri linkə baxan kimi xəbəriniz olacaq. 14 gün pulsuz.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 flex-shrink-0">
            <Link href={trialHref} className="btn btn-lg btn-primary">14 gün pulsuz sınayın</Link>
            <Link href="/login" className="btn btn-lg border border-white/20 text-white hover:bg-white/10">Daxil ol</Link>
          </div>
        </div>
      </section>

      {/* ── Contact ─────────────────────────────────────────────────────── */}
      <section id="elaqe" className="px-5 pb-20 sm:pb-24">
        <div className="max-w-6xl mx-auto">
          <p className="section-title">Əlaqə</p>
          <h2 className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight">Sualınız var? Birbaşa yazın.</h2>
          <p className="mt-3 text-slate-600 max-w-xl">Sınaq, ödəniş və demo üçün bizimlə əlaqə saxlayın — iş günlərində həmin gün cavab veririk.</p>
          <div className="mt-8 grid sm:grid-cols-2 gap-4 max-w-3xl">
            <a href={contactWa} {...ext} className="card p-5 flex items-center gap-4 hover:border-slate-300 transition-colors">
              <span className="w-11 h-11 rounded-xl bg-[#25D366] text-white flex items-center justify-center flex-shrink-0">
                <Icon name="message" className="w-5 h-5" />
              </span>
              <div>
                <p className="text-xs text-slate-500">WhatsApp</p>
                <p className="font-semibold tabular-nums">{formatWa()}</p>
              </div>
            </a>
            <a href={`mailto:${CONTACT_EMAIL}`} className="card p-5 flex items-center gap-4 hover:border-slate-300 transition-colors">
              <span className="w-11 h-11 rounded-xl bg-ink text-white flex items-center justify-center flex-shrink-0">
                <Icon name="mail" className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-xs text-slate-500">Email</p>
                <p className="font-semibold truncate">{CONTACT_EMAIL}</p>
              </div>
            </a>
          </div>
        </div>
      </section>

      {/* ── Footer ──────────────────────────────────────────────────────── */}
      <footer className="border-t border-slate-200 px-5 py-10">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 bg-ink rounded-md flex items-center justify-center text-[9px] font-bold text-white">TF</span>
            <span className="text-sm font-medium">TourFlow</span>
            <span className="text-xs text-slate-400 ml-1">· Made by Kheyransa Huseynli</span>
          </div>
          <div className="flex items-center gap-6 text-xs text-slate-500">
            <a href="#qiymetler" className="hover:text-ink transition-colors">Qiymətlər</a>
            <a href="#elaqe" className="hover:text-ink transition-colors">Əlaqə</a>
            <Link href="/privacy" className="hover:text-ink transition-colors">Məxfilik</Link>
            <Link href="/terms" className="hover:text-ink transition-colors">Şərtlər</Link>
            <Link href="/login" className="hover:text-ink transition-colors">Daxil ol</Link>
          </div>
        </div>
        <p className="max-w-6xl mx-auto mt-6 pt-6 border-t border-slate-100 text-xs text-slate-400 text-center sm:text-left">
          © {new Date().getFullYear()} TourFlow. Bütün hüquqlar qorunur.
        </p>
      </footer>
    </div>
  );
}
