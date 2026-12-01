import Link from "next/link";
import { BookOpen, Cloud, Compass, Languages, MessageCircle, TrendingUp } from "lucide-react";
import { DemoButton } from "@/components/AuthActions";
import { Tilt3D } from "@/components/Tilt3D";
import { allLessons, dailyWord, levels } from "@/lib/curriculum";

const features = [
  { Icon: Compass, tint: "text-indigo-500 bg-indigo-500/12", en: "Complete A1–C2 curriculum", ar: "منهج متكامل من A1 إلى C2", bodyEn: `${allLessons.length} full lessons across all six CEFR levels with dialogues, Arabic grammar guides, listening, reading and quizzes.`, bodyAr: `${allLessons.length} درساً كاملاً عبر جميع المستويات الستة مع حوارات وشرح قواعد بالعربي واستماع وقراءة واختبارات.` },
  { Icon: Languages, tint: "text-pink-500 bg-pink-500/12", en: "Built for two languages", ar: "مصمّم للغتين", bodyEn: "Every phrase and grammar point is explained in Arabic and English. Switch the whole interface direction instantly.", bodyAr: "كل عبارة وقاعدة مشروحة بالعربية والإنجليزية، مع تبديل فوري لاتجاه الواجهة." },
  { Icon: Cloud, tint: "text-sky-500 bg-sky-500/12", en: "Offline-first", ar: "يعمل بدون اتصال", bodyEn: "Download lessons into IndexedDB, answer exercises offline and sync your progress when you reconnect.", bodyAr: "نزّل الدروس وأجب عن التمارين بدون اتصال وزامن تقدّمك عند العودة." },
  { Icon: MessageCircle, tint: "text-emerald-500 bg-emerald-500/12", en: "Conversation & Podcasts", ar: "المحادثة والبودكاست", bodyEn: "Role-play real Argentine & international situations plus 8 offline interactive podcast episodes.", bodyAr: "محاكاة مواقف واقعية مع بودكاست تفاعلي وخريطة أنمي لثقافة الأرجنتين." },
  { Icon: BookOpen, tint: "text-orange-500 bg-orange-500/12", en: "Vocabulary that sticks", ar: "مفردات تدوم", bodyEn: "Save words, build flashcards and review on a spaced-repetition schedule that adapts to your mistakes.", bodyAr: "احفظ الكلمات واستخدم البطاقات ومراجعة متباعدة تتكيف مع أخطائك." },
  { Icon: TrendingUp, tint: "text-violet-500 bg-violet-500/12", en: "Know your progress", ar: "اعرف تقدّمك", bodyEn: "Sequential stage unlocks, streaks, weekly activity, accuracy tracking and 150-day Argentine missions.", bodyAr: "مراحل متدرجة لا تُفتح قبل إتمام سابقها، مع سلاسل وتحديات 150 يوماً." },
];

export default function HomePage() {
  return (
    <div className="hero-gradient min-h-screen">
      <header className="mx-auto max-w-6xl px-5 py-6 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.jpg" alt="MARTINTO Logo" className="w-10 h-10 rounded-2xl object-cover shadow-md border border-[var(--border)] shrink-0" />
        <span className="font-extrabold text-xl tracking-tight">MARTINTO<span className="text-[var(--accent)]">.</span></span>
        <nav className="ms-auto hidden md:flex items-center gap-5 text-sm font-semibold muted">
          <a href="#features" className="hover:text-[var(--text)]">Features</a>
          <a href="#path" className="hover:text-[var(--text)]">CEFR path</a>
          <Link href="/app/learn" className="hover:text-[var(--text)]">Curriculum</Link>
        </nav>
        <Link href="/login" className="btn btn-ghost btn-sm ms-auto md:ms-0">Sign in</Link>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 pt-12 md:pt-20 pb-16 grid md:grid-cols-2 gap-12 items-center">
          <div className="pop">
            <span className="chip !bg-indigo-500/10 !text-[var(--brand)]">🇪🇸 Spanish · 🇸🇦 العربية · 🇬🇧 English</span>
            <h1 className="mt-5 text-[clamp(2.7rem,6vw,4.6rem)] font-black leading-[1.03] tracking-tight">Spanish that<br /><span className="gradient-text">stays with you.</span></h1>
            <p className="mt-5 text-lg muted max-w-lg leading-relaxed">A premium, offline-first learning path from your first «hola» to confident conversation — built for Arabic and English speakers.</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/register" className="btn btn-primary !px-7 !py-3">Start learning free →</Link>
              <DemoButton label="Explore the demo" />
              <Link href="/app" className="btn btn-ghost !px-6 !py-3">Guest mode</Link>
            </div>
            <p className="mt-4 text-xs muted">Demo account: <b>demo@lingua.app</b> / <b>demo1234</b> · Admin: <b>admin@lingua.app</b> / <b>admin1234</b></p>
          </div>
          <div className="relative pop">
            <div className="orbit-glow absolute -inset-6 bg-gradient-to-br from-indigo-400/25 to-orange-300/25 blur-3xl rounded-full" />
            <Tilt3D intensity={10} className="float-3d">
              <div className="relative card p-6">
                <div className="flex items-center justify-between mb-5"><div><div className="text-xs muted uppercase tracking-widest">Today&apos;s plan</div><div className="font-bold text-lg">A1 · First steps</div></div><span className="chip">🔥 12 day streak</span></div>
                <div className="progress-track mb-6"><div className="progress-fill" style={{ width: "68%" }} /></div>
                <div className="grid grid-cols-3 gap-3 mb-5">
                  {[["4/6", "Lessons"], ["86%", "Accuracy"], ["28m", "Study"]].map(([v, k]) => <div key={k} className="soft rounded-2xl p-3 text-center"><div className="text-xl font-black">{v}</div><div className="text-[10px] muted uppercase">{k}</div></div>)}
                </div>
                <div className="rounded-2xl border border-[var(--border)] p-4">
                  <div className="text-xs muted mb-1">Palabra del día</div>
                  <div className="text-2xl font-black" dir="ltr">{dailyWord.es}</div>
                  <div className="text-sm muted">{dailyWord.ar} · {dailyWord.en}</div>
                </div>
                <div className="mt-4 flex gap-2"><Link href="/app/learn" className="btn btn-primary btn-sm flex-1">Continue lesson →</Link></div>
              </div>
            </Tilt3D>
          </div>
        </section>

        <section id="features" className="mx-auto max-w-6xl px-5 py-14">
          <h2 className="text-3xl md:text-4xl font-black text-center mb-3">Everything you need to <span className="gradient-text">go further</span></h2>
          <p className="text-center muted mb-10">Thoughtful learning design, not another vocabulary spreadsheet.</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {features.map((f) => {
              const Icon = f.Icon;
              return <div key={f.en} className="lesson-card card p-6"><div className={`stat-icon ${f.tint} mb-4`}><Icon size={21} /></div><h3 className="font-bold mb-2">{f.en} <span className="muted font-normal">/ {f.ar}</span></h3><p className="text-sm muted leading-relaxed">{f.bodyEn} <span className="hidden">{f.bodyAr}</span></p></div>;
            })}
          </div>
        </section>

        <section id="path" className="mx-auto max-w-6xl px-5 py-14">
          <div className="card p-6 md:p-10">
            <div className="flex flex-wrap items-end justify-between gap-3 mb-8"><div><h2 className="text-3xl font-black">One path. Six levels.</h2><p className="muted mt-1">{allLessons.length} complete published lessons taking you from A1 fundamentals to C2 proficiency.</p></div><Link href="/app/learn" className="btn btn-outline">View curriculum →</Link></div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3">
              {levels.map((l) => {
                const count = allLessons.filter((x) => x.levelId === l.id).length;
                return <Link href="/app/learn" key={l.id} className="rounded-2xl border border-[var(--border)] p-4 bg-indigo-500/5 hover:border-[var(--brand)] transition">
                  <div className="text-xs muted font-bold">CEFR</div><div className="text-2xl font-black my-1">{l.id}</div><div className="text-xs font-semibold">{l.titleEn}</div>
                  <div className="text-[11px] text-[var(--brand)] font-semibold mt-2">{count} lessons · Ready</div>
                </Link>;
              })}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-14 text-center">
          <h2 className="text-3xl md:text-5xl font-black mb-4">Your first conversation<br />starts today.</h2>
          <p className="muted mb-7">No credit card. No pressure. Just twelve minutes to your first real Spanish sentence.</p>
          <Link href="/register" className="btn btn-primary !px-8 !py-3">Create your free account →</Link>
        </section>
      </main>
      <footer className="border-t border-[var(--border)] py-8 text-center text-xs muted px-5">
        MARTINTO · Spanish for Arabic & English speakers · Next.js + PostgreSQL + IndexedDB
        <div className="mt-2">AI tutor uses OpenAI only when a server key is configured; otherwise the built-in rule-based tutor is clearly labelled.</div>
      </footer>
    </div>
  );
}
