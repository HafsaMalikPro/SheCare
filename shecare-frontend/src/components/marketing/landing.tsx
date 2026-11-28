import { ArrowRight, Baby, CalendarHeart, Check, Download, FileText, Flower2, HeartHandshake, Lock, ShieldCheck, Sparkles, Sprout, Sun, Timer, Waypoints } from 'lucide-react';
import Image, { type StaticImageData } from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import phoneCycle from '@/assets/marketing/app-phone-cycle.png';
import phoneDashboard from '@/assets/marketing/app-phone-dashboard.png';
import phoneInsights from '@/assets/marketing/app-phone-insights.png';
import photoCycles from '@/assets/marketing/photo-cycles.jpg';
import photoFertility from '@/assets/marketing/photo-fertility.jpg';
import photoHero from '@/assets/marketing/photo-hero.jpg';
import photoMenopause from '@/assets/marketing/photo-menopause.jpg';
import photoPregnancy from '@/assets/marketing/photo-pregnancy.jpg';
import photoPrivacy from '@/assets/marketing/photo-privacy.jpg';
import photoWellbeing from '@/assets/marketing/photo-wellbeing.jpg';

/**
 * Landing page. Photos: Pexels License (see src/assets/marketing/CREDITS.md); no quotes or claims are attached to the
 * people pictured. Screens: real SheCare UI with a fictional demo account. Every feature named here exists today;
 * there are no invented user numbers, testimonials or features.
 */

const gradientText = 'bg-gradient-to-r from-[#6a3fc0] via-[#9446b4] to-[#c0407f] bg-clip-text text-transparent';
const primaryBtn =
  'inline-flex h-14 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#6a3fc0] to-[#b23f86] px-8 text-[17px] font-semibold text-white shadow-[0_18px_34px_-14px_rgba(106,63,192,0.75)] transition hover:-translate-y-0.5 hover:brightness-110 focus-visible:ring-4 focus-visible:ring-[#c9b3f0] focus-visible:outline-none';
const secondaryBtn =
  'inline-flex h-14 items-center justify-center gap-2 rounded-full border-2 border-[#d9c8f4] bg-white/90 px-8 text-[17px] font-semibold text-[#5a3a9e] transition hover:border-[#a98ae0] hover:bg-white focus-visible:ring-4 focus-visible:ring-[#c9b3f0] focus-visible:outline-none';

/* ───────────────────────── shared pieces ───────────────────────── */

const CHIP_TONES = {
  sky: 'from-[#4b3bb5] to-[#6a52d0]',
  rose: 'from-[#9c2a5d] to-[#b8366f]',
  teal: 'from-[#7a2f9e] to-[#9a3fae]',
  violet: 'from-[#5a34ad] to-[#7546c8]',
} as const;

function FeatureChip({ icon, title, body, tone, className }: { icon: ReactNode; title: string; body: string; tone: keyof typeof CHIP_TONES; className?: string }) {
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-white/50 bg-gradient-to-br ${CHIP_TONES[tone]} py-3 pr-5 pl-3 text-white shadow-[0_20px_40px_-16px_rgba(60,25,120,0.6)] ${className ?? ''}`}>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/20" aria-hidden>
        {icon}
      </span>
      <span>
        <span className="block text-[15px] leading-tight font-bold">{title}</span>
        <span className="mt-0.5 block text-[13px] leading-tight text-white">{body}</span>
      </span>
    </div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-xs font-bold tracking-[0.2em] text-[#6a3fc0] uppercase">{children}</p>;
}

function PhoneFrame({ src, alt, className }: { src: StaticImageData; alt: string; className?: string }) {
  return (
    <div className={`relative rounded-[2.4rem] border-[7px] border-[#1d1530] bg-[#1d1530] shadow-[0_34px_60px_-24px_rgba(45,20,90,0.6)] ${className ?? ''}`}>
      <div className="absolute top-2 left-1/2 z-10 h-4 w-20 -translate-x-1/2 rounded-full bg-[#1d1530]" aria-hidden />
      <Image src={src} alt={alt} placeholder="blur" sizes="240px" className="h-auto w-full rounded-[1.9rem]" />
    </div>
  );
}

/* ───────────────────────── hero ───────────────────────── */

export function LandingHero() {
  const faces = [photoCycles, photoFertility, photoPregnancy, photoMenopause];
  return (
    <section className="relative overflow-hidden bg-gradient-to-br from-[#faf6fe] via-[#fdfafd] to-[#fbf3f7]">
      <div className="pointer-events-none absolute -top-40 -left-40 h-[560px] w-[560px] rounded-full bg-[#ece1fc] blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -right-20 bottom-0 h-[420px] w-[420px] rounded-full bg-[#fde2ee] blur-3xl" aria-hidden />
      <div className="relative mx-auto grid max-w-7xl items-center gap-16 px-5 pt-10 pb-20 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-16 lg:pb-28">
        <div>
          <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#e3d6f6] bg-white/90 px-4 py-1.5 text-[13px] font-semibold text-[#5a3a9e] shadow-sm">
            <ShieldCheck className="h-4 w-4" aria-hidden /> Private by design · Free to start
          </p>
          <h1 className="font-sans text-[44px] leading-[1.02] font-extrabold tracking-[-0.03em] text-[#120b22] sm:text-[68px]">
            Your personal
            <span className={`block pb-2 ${gradientText}`}>health companion</span>
          </h1>
          <p className="mt-5 max-w-xl text-[19px] leading-relaxed text-[#4a4458]">
            Private, honest and made for women’s health, from your first period to menopause. Track cycles, symptoms, PCOS, fertility, pregnancy and more, all in one place.
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/register" className={primaryBtn}>
              <Sparkles className="h-5 w-5" aria-hidden /> Create your free account
            </Link>
            <Link href="/how-it-works" className={secondaryBtn}>
              See how it works <ArrowRight className="h-5 w-5" aria-hidden />
            </Link>
          </div>
          <div className="mt-11 flex items-center gap-4">
            <div className="flex shrink-0 -space-x-3" aria-hidden>
              {faces.map((f, i) => (
                <Image key={i} src={f} alt="" sizes="48px" className="h-12 w-12 rounded-full border-[3px] border-white object-cover object-top shadow-md" />
              ))}
            </div>
            <p className="text-[15px] leading-snug text-[#3d3550]">
              <span className="font-bold text-[#120b22]">Every stage of life</span>
              <br />
              cycles, PCOS, fertility, pregnancy, menopause
            </p>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[520px] lg:mr-0">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[2.75rem] bg-gradient-to-b from-[#e7dafb] to-[#f6d9e8] shadow-[0_50px_90px_-45px_rgba(90,40,150,0.65)]">
            <Image
              src={photoHero}
              alt="A smiling woman looking at her phone"
              placeholder="blur"
              preload
              sizes="(min-width: 1024px) 520px, 92vw"
              className="h-full w-full object-cover object-[50%_20%] mix-blend-multiply"
            />
            <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-[#5a34ad]/25 to-transparent" aria-hidden />
          </div>
          <FeatureChip tone="sky" icon={<CalendarHeart className="h-5 w-5" />} title="Cycle tracking" body="Ranges, never guesses" className="float-slow absolute top-[9%] -left-4 sm:-left-16" />
          <FeatureChip tone="rose" icon={<Flower2 className="h-5 w-5" />} title="PCOS support" body="Made for irregular cycles" className="float-slower absolute top-[40%] -right-3 sm:-right-10" />
          <FeatureChip tone="teal" icon={<FileText className="h-5 w-5" />} title="Doctor-ready reports" body="PDF or CSV in a tap" className="float-slower absolute bottom-[18%] -left-4 hidden sm:flex sm:-left-14" />
          <FeatureChip tone="violet" icon={<Lock className="h-5 w-5" />} title="Private by design" body="No ads, no trackers" className="float-slow absolute -bottom-6 right-4 sm:right-8" />
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────── life stages (photo cards) ───────────────────────── */

export function LifeStages() {
  const stages = [
    { href: '/pcos', photo: photoCycles, icon: <Flower2 className="h-5 w-5" />, title: 'Cycles & PCOS', body: 'Periods, flow, spotting and symptoms, with no fixed 28-day assumption.', alt: 'A smiling woman in a purple hoodie', big: true },
    { href: '/fertility', photo: photoFertility, icon: <Sprout className="h-5 w-5" />, title: 'Fertility', body: 'BBT, LH tests and observations, with honest uncertainty.', alt: 'A woman smiling at her phone on a sofa' },
    { href: '/pregnancy', photo: photoPregnancy, icon: <Baby className="h-5 w-5" />, title: 'Pregnancy', body: 'Appointments, milestones and notes, kept as their own episode.', alt: 'A smiling pregnant woman outdoors' },
    { href: '/postpartum', photo: photoWellbeing, icon: <HeartHandshake className="h-5 w-5" />, title: 'Postpartum & wellbeing', body: 'Recovery, sleep, mood and feeding, centred on you.', alt: 'A relaxed woman smiling at home' },
    { href: '/menopause', photo: photoMenopause, icon: <Sun className="h-5 w-5" />, title: 'Menopause', body: 'Hot flashes, sleep, triggers and treatments over time.', alt: 'A smiling woman with glasses in a lavender shirt' },
  ];
  return (
    <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
      <div className="mb-12 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <div className="max-w-2xl">
          <Eyebrow>Every stage</Eyebrow>
          <h2 className="font-sans text-[34px] leading-tight font-extrabold tracking-[-0.02em] text-[#120b22] sm:text-[46px]">
            One record that <span className={gradientText}>grows with you</span>
          </h2>
        </div>
        <p className="max-w-md text-lg text-[#4a4458]">Switch on only what fits your life today. Your history stays intact when your life stage changes.</p>
      </div>
      <ul className="grid gap-5 sm:grid-cols-2 lg:auto-rows-[260px] lg:grid-cols-4">
        {stages.map((s) => (
          <li key={s.title} className={s.big ? 'sm:col-span-2 lg:row-span-2' : ''}>
            <Link href={s.href} className="group relative block h-72 overflow-hidden rounded-[2rem] shadow-[0_24px_50px_-30px_rgba(60,25,120,0.6)] focus-visible:ring-4 focus-visible:ring-[#c9b3f0] focus-visible:outline-none lg:h-full">
              <Image src={s.photo} alt={s.alt} placeholder="blur" sizes={s.big ? '(min-width: 1024px) 600px, 92vw' : '(min-width: 1024px) 300px, 92vw'} className="absolute inset-0 h-full w-full object-cover object-top transition duration-500 group-hover:scale-105" />
              <span className="absolute inset-0 bg-gradient-to-t from-[#140a28]/90 via-[#140a28]/35 to-transparent" aria-hidden />
              <span className="absolute inset-x-0 bottom-0 p-6">
                <span className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/20 text-white backdrop-blur" aria-hidden>
                  {s.icon}
                </span>
                <span className={`block font-sans font-bold text-white ${s.big ? 'text-3xl' : 'text-xl'}`}>{s.title}</span>
                <span className="mt-1 block max-w-sm text-[15px] leading-snug text-white">{s.body}</span>
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-white">
                  Learn more <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ───────────────────────── why SheCare ───────────────────────── */

export function FeatureHighlights() {
  const items = [
    { icon: <Waypoints className="h-6 w-6" />, title: 'One continuous timeline', body: 'Periods, symptoms, mood, sleep, medications and appointments in one searchable history.', tone: 'from-[#6a3fc0] to-[#8d5ad6]' },
    { icon: <Sparkles className="h-6 w-6" />, title: 'Estimates that explain themselves', body: 'A range, its confidence and why. When your data is too irregular, SheCare says so.', tone: 'from-[#b23f86] to-[#d0619f]' },
    { icon: <Lock className="h-6 w-6" />, title: 'Privacy you can see', body: 'Consent per purpose, a plain-language data map, and export or deletion with visible status.', tone: 'from-[#4b3bb5] to-[#7a68dd]' },
    { icon: <Timer className="h-6 w-6" />, title: 'Logging in seconds', body: 'One-tap symptoms, favourites and templates. Only the date and the symptom are required.', tone: 'from-[#7a2f9e] to-[#a24bb5]' },
    { icon: <FileText className="h-6 w-6" />, title: 'Doctor-ready reports', body: 'Pick a date range and categories, preview, then download a PDF or CSV of just that.', tone: 'from-[#9c2a5d] to-[#c4487f]' },
    { icon: <Download className="h-6 w-6" />, title: 'Yours to keep', body: 'Your history, corrections, export and deletion are never locked behind a subscription.', tone: 'from-[#5a34ad] to-[#b23f86]' },
  ];
  return (
    <section className="bg-gradient-to-b from-[#f6f0fd] to-[#fdf8fb] py-20 sm:py-28">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto mb-14 max-w-2xl text-center">
          <Eyebrow>Why SheCare</Eyebrow>
          <h2 className="font-sans text-[34px] leading-tight font-extrabold tracking-[-0.02em] text-[#120b22] sm:text-[46px]">
            Built for journeys a <span className={gradientText}>period calendar</span> can’t hold
          </h2>
          <p className="mt-4 text-lg text-[#4a4458]">No fixed 28-day assumption. No guesses written into your history. No paywall on your own records.</p>
        </div>
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((f) => (
            <li key={f.title} className="rounded-[1.75rem] border border-[#ece3f8] bg-white p-7 shadow-[0_20px_45px_-35px_rgba(60,25,120,0.55)] transition hover:-translate-y-1 hover:shadow-[0_26px_50px_-30px_rgba(60,25,120,0.6)]">
              <span className={`mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br ${f.tone} text-white shadow-lg`} aria-hidden>
                {f.icon}
              </span>
              <h3 className="font-sans text-xl font-bold text-[#120b22]">{f.title}</h3>
              <p className="mt-2 text-[15.5px] leading-relaxed text-[#4a4458]">{f.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ───────────────────────── product showcase ───────────────────────── */

export function ProductShowcase() {
  const shots = [
    { src: phoneDashboard, title: 'Your day at a glance', body: 'Your next estimated window, upcoming appointments and latest entries.', alt: 'SheCare dashboard on a phone' },
    { src: phoneCycle, title: 'A calendar that tells the truth', body: 'What you confirmed and what SheCare estimates always look different.', alt: 'SheCare cycle calendar on a phone' },
    { src: phoneInsights, title: 'Patterns with context', body: 'Every chart shows its sample size and caveats, never a diagnosis.', alt: 'SheCare insights on a phone' },
  ];
  return (
    <section className="relative overflow-hidden py-20 sm:py-28">
      <div className="pointer-events-none absolute top-1/3 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#ece1fc] via-[#f8e4f0] to-[#efe4fb] blur-3xl" aria-hidden />
      <div className="relative mx-auto max-w-7xl px-5 sm:px-8">
        <div className="mx-auto mb-16 max-w-2xl text-center">
          <Eyebrow>See it in action</Eyebrow>
          <h2 className="font-sans text-[34px] leading-tight font-extrabold tracking-[-0.02em] text-[#120b22] sm:text-[46px]">Calm, clear and quick</h2>
          <p className="mt-4 text-lg text-[#4a4458]">Real SheCare screens, shown with a fictional demo account.</p>
        </div>
        <ul className="grid gap-14 sm:grid-cols-3 sm:gap-8">
          {shots.map((s, i) => (
            <li key={s.title} className={`flex flex-col items-center text-center ${i === 1 ? 'sm:-mt-10' : 'sm:mt-8'}`}>
              <PhoneFrame src={s.src} alt={s.alt} className="w-[240px]" />
              <h3 className="mt-8 font-sans text-xl font-bold text-[#120b22]">{s.title}</h3>
              <p className="mt-2 max-w-[270px] text-[15.5px] leading-relaxed text-[#4a4458]">{s.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ───────────────────────── privacy & promises ───────────────────────── */

export function PrivacySplit() {
  const promises = [
    'An estimate never becomes a confirmed record. Only you confirm, edit or delete.',
    'Your history, export and deletion are never behind a subscription.',
    'We never infer pregnancy, a condition or your life stage from what you log.',
    'No advertising or third-party trackers, and your health data is never sold.',
    'Reminders only when you ask, with quiet hours. No streaks, no guilt.',
  ];
  return (
    <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
      <div className="grid items-center gap-14 lg:grid-cols-2">
        <div className="relative mx-auto w-full max-w-[520px]">
          <div className="relative aspect-[4/5] overflow-hidden rounded-[2.75rem] shadow-[0_50px_90px_-45px_rgba(90,40,150,0.6)]">
            <Image src={photoPrivacy} alt="A smiling woman in a lavender shirt using her phone" placeholder="blur" sizes="(min-width: 1024px) 520px, 92vw" className="h-full w-full object-cover" />
          </div>
          <div className="absolute -right-3 bottom-10 max-w-[260px] rounded-2xl border border-white/60 bg-white/95 p-5 shadow-[0_24px_50px_-20px_rgba(60,25,120,0.5)] backdrop-blur sm:-right-10">
            <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-[#5a34ad] to-[#b23f86] text-white" aria-hidden>
              <ShieldCheck className="h-5 w-5" />
            </span>
            <p className="font-sans text-lg font-bold text-[#120b22]">Your data, your rules</p>
            <p className="mt-1 text-sm leading-snug text-[#4a4458]">Export everything, or delete your account, whenever you choose.</p>
          </div>
        </div>
        <div>
          <Eyebrow>Our promises</Eyebrow>
          <h2 className="font-sans text-[34px] leading-tight font-extrabold tracking-[-0.02em] text-[#120b22] sm:text-[46px]">
            Privacy you can <span className={gradientText}>actually see</span>
          </h2>
          <p className="mt-4 max-w-lg text-lg text-[#4a4458]">Reproductive health information deserves exceptional care. These are the rules SheCare is built on.</p>
          <ul className="mt-8 space-y-4">
            {promises.map((p) => (
              <li key={p} className="flex gap-3 text-[16px] leading-relaxed text-[#2d2640]">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6a3fc0] to-[#b23f86] text-white" aria-hidden>
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                </span>
                {p}
              </li>
            ))}
          </ul>
          <Link href="/privacy-security" className={`${secondaryBtn} mt-9`}>
            How we protect your data <ArrowRight className="h-5 w-5" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
