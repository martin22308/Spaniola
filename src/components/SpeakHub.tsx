"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CalendarDays, Flame, Mic, MessageCircle, Sparkles, Volume2, WifiOff } from "lucide-react";
import { useApp } from "@/components/Providers";
import { conversationForDay, conversations, type Cefr } from "@/lib/conversations";
import { dayKey } from "@/lib/plan";
import { offline } from "@/lib/offline";
import { getOfflineCompletedLessonIds, getOfflineLessonSummaries } from "@/lib/offline-curriculum";
import { computeCefrUnlockMap, type LevelUnlockInfo } from "@/lib/progression";
import { speakText, unlockSpeech } from "@/lib/speech";

type ProgressRow = { conversationId: string; day: string; bestScore: number; attempts: number; turnsSpoken: number };
type HubData = { progress: ProgressRow[]; streak: number; completedToday: number; totalTurns: number };

const LEVELS: Cefr[] = ["A0", "A1", "A2", "B1", "B2", "C1", "C2"];

export function SpeakHub() {
  const { pick, online, toast, character } = useApp();
  const today = dayKey(new Date());
  const [data, setData] = useState<HubData>({ progress: [], streak: 0, completedToday: 0, totalTurns: 0 });
  const [level, setLevel] = useState<Cefr | "all">("all");
  const [loading, setLoading] = useState(true);
  const [unlockMap, setUnlockMap] = useState<Record<string, LevelUnlockInfo>>({});

  const loadProgress = useCallback(async () => {
    if (online) {
      try {
        const res = await fetch("/api/speak", { cache: "no-store" });
        if (res.ok) {
          const json = await res.json();
          const next = {
            progress: (json.progress ?? []) as ProgressRow[],
            streak: json.streak ?? 0, completedToday: json.completedToday ?? 0, totalTurns: json.totalTurns ?? 0,
          };
          setData(next);
          await offline.put("meta", { id: "speak-hub", data: next, cachedAt: Date.now() }).catch(() => undefined);
          setLoading(false); return;
        }
      } catch { /* fall back to the local copy below */ }
    }
    const cached = await offline.get<{ id: string; data: HubData }>("meta", "speak-hub").catch(() => undefined);
    if (cached?.data) setData(cached.data);
    setLoading(false);
  }, [online]);

  useEffect(() => {
    void Promise.resolve().then(() => loadProgress());
  }, [loadProgress]);

  useEffect(() => {
    async function loadUnlocks() {
      const offlineDone = await getOfflineCompletedLessonIds().catch(() => new Set<number>());
      let summaries: { id: number; cefr: string; published?: boolean; completed?: boolean }[] = [];
      if (online) {
        try {
          const res = await fetch("/api/lessons", { cache: "no-store" });
          if (res.ok) {
            const j = (await res.json()) as { lessons?: typeof summaries };
            summaries = j.lessons ?? [];
          }
        } catch { /* fall back to local summaries */ }
      }
      if (!summaries.length) {
        summaries = await getOfflineLessonSummaries().catch(() => []);
      }
      setUnlockMap(computeCefrUnlockMap(summaries, offlineDone));
    }
    void loadUnlocks();
  }, [online]);

  const isCefrUnlocked = (c: Cefr) => unlockMap[c]?.unlocked ?? (c === "A0" || c === "A1");
  const unlockedLevels = LEVELS.filter(isCefrUnlocked);
  const daily = conversationForDay(today, level === "all" ? (unlockedLevels.length ? unlockedLevels : ["A0", "A1"]) : [level]);
  const list = level === "all" ? conversations : conversations.filter((c) => c.level === level);
  const scoreFor = (id: string) => Math.max(0, ...data.progress.filter((p) => p.conversationId === id).map((p) => p.bestScore));
  const doneToday = data.progress.filter((p) => p.day === today).length;

  function speak(text: string) {
    unlockSpeech();
    if (!speakText(text, { lang: "es-AR", rate: 0.92, gender: character ?? undefined })) {
      toast(pick("Speech playback isn't available in this browser.", "تشغيل الصوت غير متاح في هذا المتصفح."), "error");
    }
  }

  return <div className="space-y-7 pop max-w-6xl mx-auto">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 text-xs font-black tracking-[.16em] uppercase text-emerald-600"><MessageCircle size={14} /> {pick("DAILY SPEAKING", "المحادثة اليومية")}</div>
        <h1 className="text-3xl md:text-[2.4rem] font-black mt-2 tracking-tight">{pick("Speak from day one.", "اتكلم من أول يوم.")}</h1>
        <p className="muted text-sm mt-2 max-w-2xl leading-relaxed">{pick(
          "Real everyday situations, fully offline. Every conversation is bundled inside the app, so you can practise on a plane, in the metro or with no signal at all.",
          "مواقف يومية حقيقية، تعمل بالكامل بدون إنترنت. كل محادثة محفوظة داخل التطبيق، فتقدر تتدرّب في الطائرة أو المترو أو بدون شبكة.",
        )}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => speak("¡Hola! Qué bueno practicar español juntos hoy.")}
          className="chip !py-2 !px-3 !bg-indigo-500/10 !text-indigo-600 dark:!text-indigo-300 hover:opacity-85 transition"
        >
          🎧 {pick("Headphone friendly", "يدعم السماعة العادية")}
        </button>
        <span className="chip !py-2 !px-3"><Flame size={14} className="text-orange-500" /> {data.streak} {pick("day streak", "يوم متتالي")}</span>
        <span className="chip !py-2 !px-3"><CalendarDays size={14} /> {doneToday}/{Math.min(3, list.length)} {pick("today", "اليوم")}</span>
      </div>
    </div>

    {!online && <div className="rounded-xl px-4 py-3 text-xs font-semibold bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center gap-2"><WifiOff size={15} /> {pick("Offline mode active — every conversation below works without a connection. Results sync when you're back.", "الوضع بدون اتصال نشط — كل المحادثات أدناه تعمل بلا اتصال. النتائج تتزامن عند عودة الشبكة.")}</div>}

    <section className="relative overflow-hidden rounded-[24px] bg-gradient-to-br from-[#0f5132] via-[#136f43] to-[#1a8f5c] text-white p-6 md:p-8 shadow-[0_20px_55px_-35px_rgba(15,81,50,.85)]">
      <div aria-hidden className="absolute h-64 w-64 rounded-full bg-emerald-300/20 blur-3xl -top-16 -end-10" />
      <div className="relative">
        <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-bold tracking-wide"><Sparkles size={13} /> {pick("TODAY'S SCENARIOS", "مواقف اليوم")}</div>
        <h2 className="text-2xl md:text-3xl font-black mt-5 max-w-lg leading-tight">{pick("Three situations picked for you today.", "ثلاثة مواقف مختارة لك اليوم.")}</h2>
        <p className="text-sm text-emerald-50/80 mt-2 max-w-xl">{pick("They rotate daily and match your current level, so you always practise something useful.", "تتغيّر يوميًا وتناسب مستواك الحالي، فتتدرّب دائمًا على شيء مفيد.")}</p>
        <div className="grid sm:grid-cols-3 gap-3 mt-6">
          {daily.slice(0, 3).map((c) => <Link key={c.id} href={`/app/speak/${c.id}`} className="rounded-2xl bg-white/10 backdrop-blur border border-white/10 p-4 hover:bg-white/[.16] transition group">
            <div className="flex items-start justify-between"><span className="text-2xl">{c.icon}</span><span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-black">{c.level}</span></div>
            <div className="font-bold mt-3 text-sm leading-snug">{pick(c.situationEn, c.situationAr)}</div>
            <div className="text-[11px] text-emerald-50/70 mt-1">{c.minutes} {pick("min", "د")} · {c.turns.filter((t) => t.role === "you").length} {pick("turns", "أدوار")}</div>
            <div className="mt-3 inline-flex items-center gap-1 text-[11px] font-black">{pick("Start", "ابدأ")} <ArrowRight size={13} className="rtl:rotate-180 group-hover:translate-x-0.5 transition" /></div>
          </Link>)}
        </div>
      </div>
    </section>

    <div className="flex flex-wrap items-center gap-2">
      <button onClick={() => setLevel("all")} className={`rounded-xl px-4 py-2 text-xs font-bold border transition ${level === "all" ? "bg-[var(--brand)] text-white border-transparent" : "card"}`}>{pick("All levels", "كل المستويات")}</button>
      {LEVELS.map((l) => {
        const unlocked = isCefrUnlocked(l);
        return (
          <button key={l} onClick={() => setLevel(l)} className={`rounded-xl px-4 py-2 text-xs font-bold border transition ${level === l ? "bg-[var(--brand)] text-white border-transparent" : "card"} ${!unlocked ? "opacity-65" : ""}`}>
            {!unlocked ? "🔒 " : ""}{l}
          </button>
        );
      })}
      <span className="text-xs muted ms-auto">{list.length} {pick("situations", "موقف")}</span>
    </div>

    {loading ? <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">{[1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="skeleton h-44 rounded-2xl" />)}</div> :
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {list.map((c) => {
          const score = scoreFor(c.id);
          const unlocked = isCefrUnlocked(c.level);
          const prereq = unlockMap[c.level]?.prerequisite ?? "A1";
          return <div key={c.id} className={`card p-5 lesson-card flex flex-col ${!unlocked ? "opacity-70" : ""}`}>
            <div className="flex items-start justify-between gap-2"><span className="text-3xl">{c.icon}</span><div className="flex items-center gap-1.5"><span className="chip">{c.level}</span>{!unlocked && <span className="chip !bg-amber-500/15 !text-amber-700 dark:!text-amber-300">🔒 {prereq}</span>}{score > 0 && <span className={`chip ${score >= 70 ? "!bg-emerald-500/15 !text-emerald-600" : "!bg-amber-500/15 !text-amber-600"}`}>{score}%</span>}</div></div>
            <h3 className="font-black mt-3 leading-snug">{pick(c.situationEn, c.situationAr)}</h3>
            <p className="text-xs muted mt-2 leading-relaxed flex-1">{pick(c.settingEn, c.settingAr)}</p>
            <div className="flex items-center gap-2 mt-3 text-[11px] muted"><Mic size={13} /> {c.turns.filter((t) => t.role === "you").length} {pick("speaking turns", "دور كلام")} · {c.minutes} {pick("min", "د")}</div>
            <div className="rounded-xl soft px-3 py-2 mt-3"><div className="text-[10px] font-black uppercase tracking-wider muted mb-1">{pick("Goal", "الهدف")}</div><div className="text-xs leading-relaxed">{pick(c.goalEn, c.goalAr)}</div></div>
            <div className="flex gap-2 mt-4">
              {unlocked ? (
                <Link href={`/app/speak/${c.id}`} className="btn btn-primary btn-sm flex-1">{score > 0 ? pick("Practise again", "تدرّب مجددًا") : pick("Start conversation", "ابدأ المحادثة")} <ArrowRight size={14} className="rtl:rotate-180" /></Link>
              ) : (
                <button type="button" onClick={() => toast(pick(`Complete ${prereq} lessons first to unlock ${c.level}`, `أكمل دروس ${prereq} أولاً لفتح محادثات ${c.level}`), "error")} className="btn btn-ghost btn-sm flex-1">🔒 {pick(`Complete ${prereq} first`, `أكمل ${prereq} أولاً`)}</button>
              )}
              <button onClick={() => speak(c.turns.find((t) => t.role === "tutor")?.es ?? "")} className="btn btn-ghost btn-sm !px-3" aria-label={pick("Hear sample line", "استمع جملة نموذجية")}><Volume2 size={15} /></button>
            </div>
          </div>;
        })}
      </div>}

    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs muted leading-relaxed">
      <b className="text-[var(--text)]">{pick("How scoring works:", "كيف يتم التقييم:")}</b>{" "}
      {pick(
        "Your reply is compared with the natural model answer for each turn — an exact match scores full marks, a mostly correct reply earns partial credit, and you always see the model plus a cultural note. Pronunciation is not automatically scored; use the speaker button and repeat aloud.",
        "تُقارَن إجابتك بالإجابة النموذجية لكل دور — التطابق التام يأخذ الدرجة الكاملة، والإجابة القريبة تأخذ درجة جزئية، وتظهر لك دائمًا الإجابة النموذجية مع ملاحظة ثقافية. النطق لا يُقيَّم آليًا؛ استخدم زر السماعة وكرّر بصوتك.",
      )}
    </div>
  </div>;
}
