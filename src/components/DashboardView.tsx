"use client";

import Link from "next/link";
import { useApp } from "@/components/Providers";
import { Tilt3D } from "@/components/Tilt3D";
import { speakText, unlockSpeech } from "@/lib/speech";
import { ArrowRight, Brain, Clock3, Sparkles } from "lucide-react";

type Lesson = { id: number; slug: string; titleEn: string; titleAr: string; summaryEn: string; summaryAr: string; cefr: string; minutes: number; unitTitleEn: string; published: boolean; completed: boolean };
type Props = {
  user: { name: string; xp: number; streak: number; avatar: string; nativeLang: string } | null;
  stats: { minutes: number; words: number; due: number; completed: number; total: number };
  activities: { day: string; minutes: number; xp: number }[];
  badges: string[];
  nextLesson: Lesson | null;
  recommended: Lesson[];
  rank: { level: number; title: string };
  practice: { due: number; sessionsToday: number };
  plan: { currentDay: number; totalDays: number; level: string; percent: number; projectedFinish: string; tasks: { type: string; titleEn: string; titleAr: string; minutes: number; href: string }[] };
  speaking: { todayId: string; todayEn: string; todayAr: string; todayIcon: string; todayLevel: string; streak: number; spokeToday: boolean; totalDays: number; totalTurns: number };
  word: { es: string; ar: string; en: string; phraseEs: string; phraseAr: string; phraseEn: string };
};

const badgeInfo: Record<string, [string, string]> = {
  "first-steps": ["🥾", "First steps"],
  "streak-7": ["🔥", "7-day streak"],
  "word-collector": ["📚", "Word collector"],
};

export function DashboardView({ user, stats, activities, badges, nextLesson, recommended, rank, practice, plan, speaking, word }: Props) {
  const { pick, lang, online, character } = useApp();
  const today = new Date();
  const greeting = today.getHours() < 12 ? (lang === "ar" ? "صباح الخير" : "Good morning") : today.getHours() < 18 ? (lang === "ar" ? "مساء الخير" : "Good afternoon") : (lang === "ar" ? "مساء الخير" : "Good evening");
  const pct = stats.total ? Math.round((stats.completed / stats.total) * 100) : 0;
  const speak = (text: string) => {
    unlockSpeech();
    speakText(text, { lang: "es-AR", rate: 0.92, gender: character ?? undefined });
  };
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setUTCDate(d.getUTCDate() - 6 + i);
    const key = d.toISOString().slice(0, 10);
    return { key, label: d.toLocaleDateString(lang === "ar" ? "ar" : "en", { weekday: "short" }), minutes: activities.find((a) => a.day === key)?.minutes ?? 0 };
  });
  const max = Math.max(...week.map((d) => d.minutes), 30);

  return <div className="space-y-6 pop min-w-0 max-w-full overflow-x-clip">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm muted font-semibold">{greeting}{user ? `, ${user.name}` : ""} 👋</p>
        <h1 className="text-3xl md:text-4xl font-black mt-1">{pick("Ready for a little Spanish today?", "جاهز للقليل من الإسبانية اليوم؟")}</h1>
      </div>
      <div className="flex gap-2 flex-wrap">
        <span className="chip">🏅 Lv {rank.level} · {rank.title}</span>
        <span className="chip">🔥 {user?.streak ?? 0} {pick("day streak", "يوم متتالي")}</span>
        <span className="chip">⚡ {user?.xp ?? 0} XP</span>
      </div>
    </div>

    {!user && <div className="card p-5 flex flex-wrap items-center gap-4 border-indigo-400/40 bg-indigo-500/5">
      <div className="flex-1"><div className="font-bold">{pick("Sign in required", "تسجيل الدخول مطلوب")}</div><p className="text-sm muted">{pick("Sign in to sync your progress across devices and unlock the full dashboard.", "سجّل الدخول لمزامنة تقدّمك عبر الأجهزة وفتح اللوحة الكاملة.")}</p></div>
      <Link href="/login" className="btn btn-primary">{pick("Sign in", "تسجيل الدخول")}</Link>
    </div>}

    <Tilt3D intensity={5}>
      <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#372f7a] to-[#231d52] text-white p-5 md:p-6 shadow-[0_6px_0_#19143d,0_22px_48px_-18px_rgba(47,39,126,.85)] border border-white/10">
        <div aria-hidden className="orbit-glow absolute h-48 w-48 rounded-full bg-violet-400/25 blur-3xl -top-12 -end-8" />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="cube-3d grid place-items-center w-12 h-12 rounded-2xl bg-white/15 border border-white/15 shrink-0"><Brain size={23} /></div>
          <div className="flex-1 min-w-0 sm:min-w-[220px]"><div className="flex flex-wrap items-center gap-2"><span className="text-[10px] uppercase tracking-[.16em] font-black text-violet-200">{pick("A SMARTER WAY TO LEARN", "طريقة أذكى للتعلّم")}</span><span className="rounded-full px-2 py-0.5 bg-white/10 text-[10px] font-semibold">{practice.sessionsToday ? pick("Practiced today", "اتدرّبت النهارده") : pick("Your daily session", "جلستك اليومية")}</span></div><h2 className="font-black text-lg mt-1">{pick("Practice a little. Remember a lot.", "اتدرّب شوية، وافتكر أكتر.")}</h2><p className="text-sm text-violet-100/75 mt-1">{practice.due > 0 ? pick(`${practice.due} words are ready for review.`, `${practice.due} كلمة حان وقت مراجعتها.`) : pick("Recall, listen and learn from your mistakes.", "افتكر، اسمع، واتعلّم من أخطائك.")}</p></div>
          <Link href="/app/practice" className="btn bg-white text-[#302966] shadow-[0_4px_0_#c7c2ea] px-5 py-3 text-sm font-black hover:bg-violet-50">{pick("Start smart practice", "ابدأ التدريب الذكي")} <ArrowRight size={16} className="rtl:rotate-180" /></Link>
        </div>
      </section>
    </Tilt3D>

    <div className="grid lg:grid-cols-[1.25fr_.75fr] gap-4 min-w-0">
      <section className="card p-4 sm:p-5 md:p-6 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0"><Sparkles size={16} className="text-[var(--brand)] shrink-0" /><h2 className="font-black">{pick("Today's mission", "مهام اليوم")}</h2><span className="chip">{plan.level} · {pick("Day", "يوم")} {plan.currentDay}/{plan.totalDays}</span></div>
          <Link href="/app/plan" className="text-xs font-bold text-[var(--brand)] hover:underline">{pick("Open 150-day plan", "افتح خطة ١٥٠ يومًا")} →</Link>
        </div>
        <div className="progress-track mt-4"><div className="progress-fill" style={{ width: `${plan.percent}%` }} /></div>
        <div className="text-[11px] muted mt-1.5">{pick(`On track for C2 by ${plan.projectedFinish}`, `في المسار للوصول إلى C2 بحلول ${plan.projectedFinish}`)}</div>
        <div className="grid sm:grid-cols-2 gap-2 mt-4">
          {plan.tasks.map((task, i) => <Link key={i} href={task.href} className="group flex items-center gap-3 rounded-xl border border-[var(--border)] p-3 hover:border-[var(--brand)] transition">
            <span className="grid place-items-center w-9 h-9 rounded-xl soft shrink-0 text-base">{task.type === "lesson" ? "🎯" : task.type === "conversation" ? "🗣" : task.type === "milestone" ? "🏁" : "🔁"}</span>
            <span className="flex-1 min-w-0"><span className="block text-sm font-bold truncate">{pick(task.titleEn, task.titleAr)}</span><span className="block text-[11px] muted">{task.minutes} {pick("min", "د")}</span></span>
            <ArrowRight size={15} className="muted rtl:rotate-180 group-hover:text-[var(--brand)]" />
          </Link>)}
        </div>
      </section>

      <Tilt3D intensity={6}>
        <Link href={`/app/speak/${speaking.todayId}`} className="card p-5 md:p-6 h-full flex flex-col justify-between relative overflow-hidden bg-[#0f5132] bg-gradient-to-br from-[#0f5132] to-[#1a8f5c] text-white border-0 shadow-[0_6px_0_#093923,0_20px_44px_-16px_rgba(16,120,76,.65)]">
          <div aria-hidden className="orbit-glow absolute h-40 w-40 rounded-full bg-emerald-300/25 blur-3xl -top-12 -end-10" />
          <div className="relative">
            <div className="flex items-center justify-between"><span className="text-[10px] font-black uppercase tracking-[.16em] text-emerald-100/80">{pick("DAILY SPEAKING · OFFLINE", "محادثة يومية · أوفلاين")}</span><span className="text-2xl float-3d">{speaking.todayIcon}</span></div>
            <h2 className="font-black text-xl mt-3 leading-snug">{pick(speaking.todayEn, speaking.todayAr)}</h2>
            <p className="text-xs text-emerald-50/80 mt-2 leading-relaxed">{pick("A real everyday situation, bundled in the app — no signal needed.", "موقف يومي حقيقي محفوظ داخل التطبيق — لا يحتاج شبكة.")}</p>
          </div>
          <div className="relative mt-5 flex items-center gap-2 flex-wrap">
            <span className="rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-bold">🔥 {speaking.streak} {pick("day streak", "يوم متتالي")}</span>
            <span className="rounded-full bg-white/15 px-3 py-1.5 text-[11px] font-bold">{speaking.todayLevel}</span>
            {speaking.spokeToday && <span className="rounded-full bg-emerald-300/25 px-3 py-1.5 text-[11px] font-bold">✓ {pick("Done today", "تم اليوم")}</span>}
          </div>
          <span className="relative mt-4 btn bg-white text-[#0f5132] shadow-[0_4px_0_#a7e3c5] px-4 py-2.5 text-sm font-black w-fit">{speaking.spokeToday ? pick("Practise again", "تدرّب مجددًا") : pick("Start speaking", "ابدأ التحدث")} <ArrowRight size={15} className="rtl:rotate-180" /></span>
        </Link>
      </Tilt3D>
    </div>

    <div className="grid lg:grid-cols-[1.65fr_1fr] gap-4 sm:gap-5 min-w-0">
      <section className="relative overflow-hidden card p-5 sm:p-6 md:p-8 text-white border-0 bg-[#3730a3] bg-gradient-to-br from-[#3730a3] via-[#4f46e5] to-[#7c3aed] min-w-0">
        <div className="absolute -top-16 -end-16 w-64 h-64 rounded-full bg-white/10 blur-2xl" />
        <div className="relative">
          <div className="flex flex-wrap justify-between items-start gap-2"><span className="chip !bg-white/15 !text-white">📅 {pick("Daily plan", "الخطة اليومية")}</span><span className="text-xs font-bold">{stats.completed}/{stats.total} {pick("lessons", "دروس")}</span></div>
          <h2 className="mt-4 sm:mt-5 text-2xl md:text-3xl font-black max-w-md">{pick("Small steps, real fluency.", "خطوات صغيرة، طلاقة حقيقية.")}</h2>
          <p className="mt-2 text-white/80 text-sm">{pick("Your next lesson builds on what you already know.", "درسك القادم يبني على ما تعرفه بالفعل.")}</p>
          <div className="mt-5 bg-white/10 rounded-2xl p-3.5 sm:p-4 backdrop-blur flex flex-wrap items-center gap-3 sm:gap-4 justify-between">
            <div className="min-w-0 flex-1"><div className="text-xs text-white/70 truncate">{nextLesson?.unitTitleEn ?? "A1 · First steps"}</div><div className="font-bold text-base sm:text-lg">{nextLesson ? pick(nextLesson.titleEn, nextLesson.titleAr) : pick("Course complete", "أكملت الدورة")}</div></div>
            {nextLesson && <Link href={`/app/lesson/${nextLesson.id}`} className="btn btn-accent shrink-0">{pick("Continue", "متابعة")} →</Link>}
          </div>
          <div className="mt-5 flex items-center gap-3"><div className="progress-track flex-1 !bg-white/20"><div className="progress-fill !bg-amber-300" style={{ width: `${pct}%` }} /></div><span className="text-sm font-bold">{pct}%</span></div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 min-w-0">
        {[
          ["⏱", stats.minutes, pick("minutes studied", "دقيقة دراسة")],
          ["📖", stats.words, pick("saved words", "كلمة محفوظة")],
          ["🔔", stats.due, pick("reviews due", "مراجعات مستحقة")],
          ["🎯", `${pct}%`, pick("course progress", "تقدّم الدورة")],
        ].map(([icon, value, label]) => <div key={String(label)} className="card p-3.5 sm:p-4 min-w-0"><div className="stat-icon soft mb-2 sm:mb-3">{icon}</div><div className="text-xl sm:text-2xl font-black">{value}</div><div className="text-xs muted mt-0.5">{label}</div></div>)}
      </div>
    </div>

    <div className="grid lg:grid-cols-[1.2fr_.8fr] gap-4 sm:gap-5 min-w-0">
      <section className="card p-4 sm:p-6 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-5"><h2 className="font-black text-lg">{pick("Weekly activity", "النشاط الأسبوعي")}</h2><span className="chip">{pick("minutes / day", "دقائق / يوم")}</span></div>
        <div className="flex items-end gap-1.5 sm:gap-2 h-36">
          {week.map((d) => <div key={d.key} className="flex-1 min-w-0 flex flex-col items-center gap-2">
            <div className="w-full flex-1 flex items-end"><div className="w-full rounded-t-xl bg-gradient-to-t from-indigo-600 to-violet-400 transition-all" style={{ height: `${Math.max(5, (d.minutes / max) * 100)}%` }} title={`${d.minutes} min`} /></div>
            <span className="text-[10px] muted font-semibold truncate max-w-full">{d.label}</span>
          </div>)}
        </div>
      </section>

      <section className="card p-4 sm:p-6 relative overflow-hidden min-w-0">
        <div className="absolute -bottom-10 -end-8 text-[9rem] opacity-[.06]">✦</div>
        <div className="flex items-center justify-between"><h2 className="font-black text-lg">{pick("Word of the day", "كلمة اليوم")}</h2><span className="chip">ES</span></div>
        <div className="mt-4 flex items-center justify-between gap-2">
          <div className="text-3xl font-black" dir="ltr">{word.es}</div>
          <button
            type="button"
            onClick={() => speak(word.es)}
            className="btn btn-ghost btn-sm !px-2.5 shrink-0"
            aria-label={pick("Hear word", "استمع للكلمة")}
          >
            🔊
          </button>
        </div>
        <div className="mt-1 text-sm muted">{word.ar} · {word.en}</div>
        <div className="mt-4 rounded-2xl soft p-3">
          <div className="text-sm font-bold" dir="ltr">{word.phraseEs}</div>
          <div className="text-xs muted mt-1">{pick(word.phraseEn, word.phraseAr)}</div>
        </div>
        <button onClick={() => speak(word.phraseEs)} className="btn btn-ghost btn-sm mt-4">🔊 {pick("Hear pronunciation", "استمع للنطق")}</button>
      </section>
    </div>

    <div className="grid lg:grid-cols-[1.2fr_.8fr] gap-5 min-w-0">
      <section className="min-w-0">
        <div className="flex items-center justify-between mb-3"><h2 className="font-black text-lg">{pick("Recommended for you", "موصى به لك")}</h2><Link href="/app/learn" className="text-sm font-bold text-[var(--brand)]">{pick("See all", "عرض الكل")} →</Link></div>
        <div className="grid sm:grid-cols-3 gap-3">
          {recommended.length ? recommended.map((l) => <Link key={l.id} href={`/app/lesson/${l.id}`} className="lesson-card card p-4 block min-w-0">
            <div className="flex justify-between"><span className="chip">{l.cefr}</span><span className="text-xs muted">⏱ {l.minutes}m</span></div>
            <div className="font-bold mt-3 text-sm leading-snug">{pick(l.titleEn, l.titleAr)}</div>
            <p className="text-xs muted mt-2 line-clamp-2">{pick(l.summaryEn, l.summaryAr)}</p>
            <div className="mt-4 text-xs font-bold text-[var(--brand)]">{pick("Start lesson", "ابدأ الدرس")} →</div>
          </Link>) : <div className="card p-6 sm:col-span-3 text-center muted text-sm">{pick("You've completed every published lesson. More content is on the roadmap!", "أكملت كل الدروس المنشورة. المزيد في خارطة الطريق!")}</div>}
        </div>
      </section>

      <div className="space-y-5 min-w-0">
        <Link href="/app/vocabulary" className="block card p-4 sm:p-5 hover:border-[var(--brand)] transition">
          <div className="flex items-center gap-3"><span className="stat-icon bg-orange-500/10 text-xl shrink-0">🔔</span><div className="min-w-0 flex-1"><div className="font-bold">{pick("Vocabulary review", "مراجعة المفردات")}</div><div className="text-xs muted">{stats.due} {pick("cards ready for you", "بطاقة جاهزة لك")}</div></div><span className="ms-auto text-xl shrink-0">→</span></div>
        </Link>
        <section className="card p-5">
          <h2 className="font-black mb-4">{pick("Achievements", "الإنجازات")}</h2>
          <div className="flex flex-wrap gap-2">
            {badges.length ? badges.map((code) => <span key={code} className="chip !py-2 !px-3" title={badgeInfo[code]?.[1]}>{badgeInfo[code]?.[0] ?? "🏆"} {badgeInfo[code]?.[1] ?? code}</span>) : <span className="text-sm muted">{pick("Complete a lesson to earn your first badge.", "أكمل درساً للحصول على أول شارة.")}</span>}
          </div>
        </section>
      </div>
    </div>

    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs muted flex items-center gap-2">
      <span>{online ? "☁" : "⚠"}</span>
      {online ? pick("All changes are synced to your account.", "جميع التغييرات متزامنة مع حسابك.") : pick("Offline mode: downloaded lessons, saved vocabulary and new progress stay on this device until you reconnect.", "وضع بدون اتصال: الدروس المحمّلة والمفردات والتقدّم تبقى على الجهاز حتى تعود للاتصال.")}
    </div>
  </div>;
}
