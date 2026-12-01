"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, AudioLines, BookOpen, Brain, Check, CheckCircle2,
  ChevronRight, CircleHelp, Clock3, Headphones, Lightbulb, LoaderCircle,
  MessageCircle, RefreshCw, RotateCcw, Sparkles, Target, Volume2, X, Zap,
} from "lucide-react";
import type { LessonContent } from "@/db/schema";
import { useApp } from "@/components/Providers";
import { allLessons } from "@/lib/curriculum";
import { flushOutbox, offline, queueEvent } from "@/lib/offline";
import { speakText, unlockSpeech } from "@/lib/speech";
import {
  applyLocalPractice, cardKey, createPracticeQuestions, emptyPracticeStats, findFocusMode,
  gradePracticeAnswer, type PracticeAnswer, type PracticeData, type PracticeMode,
  type PracticeQuestion, type PracticeWord,
} from "@/lib/practice";

type Phase = "overview" | "preview" | "question" | "finished";
type SavedStatus = "saving" | "saved" | "queued" | "error";

type OfflineLesson = {
  id: string | number; titleEn: string; titleAr: string; cefr: string; content: LessonContent;
};

function makeId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `p-${crypto.randomUUID()}`;
  return `p-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
}

function cacheKey(userId: number | undefined, focusId: number | null) {
  return `smart-practice:${userId ?? "guest"}:${focusId ?? "all"}`;
}

async function downloadedPractice(focusId: number | null): Promise<PracticeData | null> {
  const downloaded = await offline.all<OfflineLesson>("lessons");
  const pool: OfflineLesson[] = downloaded.length
    ? downloaded
    : allLessons.slice(0, 15).map((l, i) => ({
        id: i + 1,
        titleEn: l.titleEn,
        titleAr: l.titleAr,
        cefr: l.levelId,
        content: l.content,
      }));
  const selected = pool.filter((l) => l.content?.vocabulary?.length && (!focusId || Number(l.id) === focusId)).slice(0, 12);
  const chosen = selected.length ? selected : pool.filter((l) => l.content?.vocabulary?.length).slice(0, 12);
  if (!chosen.length) return null;
  const words: PracticeWord[] = chosen.flatMap((lesson) => lesson.content.vocabulary.map((word, index) => ({
    ...word, key: cardKey(Number(lesson.id), index), lessonId: Number(lesson.id), wordIndex: index,
    lessonTitleEn: lesson.titleEn, lessonTitleAr: lesson.titleAr, cefr: lesson.cefr, state: null,
  })));
  return { words, stats: emptyPracticeStats(), isGuest: true, nextLesson: null };
}

const modeLabels: Record<PracticeMode, { en: string; ar: string }> = {
  meaning: { en: "Meaning", ar: "فهم المعنى" },
  recall: { en: "Active recall", ar: "استرجاع نشط" },
  listen: { en: "Listening", ar: "استماع" },
  context: { en: "In context", ar: "في السياق" },
};

export function SmartPractice() {
  const { user, online, lang, pick, toast, character } = useApp();
  const [phase, setPhase] = useState<Phase>("overview");
  const [focusId, setFocusId] = useState<number | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [data, setData] = useState<PracticeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [cacheNotice, setCacheNotice] = useState(false);
  const [length, setLength] = useState(6);
  const [deck, setDeck] = useState<PracticeQuestion[]>([]);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [checked, setChecked] = useState(false);
  const [correct, setCorrect] = useState(false);
  const [hint, setHint] = useState(false);
  const [answers, setAnswers] = useState<PracticeAnswer[]>([]);
  const [savedStatus, setSavedStatus] = useState<SavedStatus>("saving");
  const [showExit, setShowExit] = useState(false);
  const startedAt = useRef(0);
  const sessionId = useRef("");
  const finishing = useRef(false);

  useEffect(() => {
    void Promise.resolve().then(() => {
      const value = Number(new URLSearchParams(window.location.search).get("lessonId"));
      setFocusId(Number.isInteger(value) && value > 0 ? value : null);
      setInitialized(true);
    });
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setLoadError("");
    const key = cacheKey(user?.id, focusId);
    if (navigator.onLine) {
      try {
        if (user) await flushOutbox(user.id).catch(() => 0);
        const response = await fetch(`/api/practice${focusId ? `?lessonId=${focusId}` : ""}`, { cache: "no-store" });
        if (!response.ok) throw new Error("unavailable");
        let incoming = await response.json() as PracticeData;
        // Include unsynced guest/offline sessions rather than overwriting them with server state.
        const queued = await offline.all<{ id: string; entity: string; ownerUserId?: number | null; payload: { answers?: PracticeAnswer[] }; createdAt?: string }>("outbox").catch(() => []);
        for (const event of queued.filter((e) => e.entity === "practice_session" && (e.ownerUserId == null || e.ownerUserId === user?.id))) {
          if (Array.isArray(event.payload?.answers)) {
            const date = event.createdAt ? new Date(event.createdAt) : new Date();
            incoming = applyLocalPractice(incoming, event.payload.answers, Number.isFinite(date.getTime()) ? date : new Date());
          }
        }
        setData(incoming); setCacheNotice(false);
        await offline.put("meta", { id: key, data: incoming, cachedAt: Date.now() }).catch(() => undefined);
        setLoading(false); return;
      } catch { /* use the last saved practice set if one is available */ }
    }
    try {
      const cached = await offline.get<{ id: string; data: PracticeData }>("meta", key);
      const fallback = cached?.data ?? await downloadedPractice(focusId);
      if (fallback) { setData(fallback); setCacheNotice(true); }
      else setLoadError(pick("No downloaded practice is available yet. Connect once or download a lesson to get started.", "لا يوجد تدريب محفوظ على الجهاز بعد. اتصل بالإنترنت مرة واحدة أو نزّل درساً لتبدأ."));
    } catch {
      setLoadError(pick("We couldn't load your practice right now. Please try again.", "تعذّر تحميل التدريب الآن. حاول مرة أخرى."));
    }
    setLoading(false);
  }, [user, focusId, pick]);

  useEffect(() => {
    if (!initialized || phase !== "overview") return;
    let cancelled = false;
    const run = async () => { if (!cancelled) await load(); };
    run();
    return () => { cancelled = true; };
    // Reload when account, connection, focus, or interface language changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialized, user?.id, online, focusId, lang]);

  function speak(text: string) {
    unlockSpeech();
    if (!speakText(text, { lang: "es-AR", rate: 0.92, gender: character ?? undefined })) {
      toast(pick("Speech playback isn't available in this browser.", "تشغيل الصوت غير متاح في هذا المتصفح."), "error");
    }
  }

  function start() {
    if (!data?.words.length) return;
    const canSpeak = "speechSynthesis" in window;
    const questions = createPracticeQuestions(data.words, length, canSpeak, Date.now(), findFocusMode(data.stats.modes));
    if (!questions.length) { toast(pick("No practice words are available yet.", "لا توجد كلمات متاحة للتدريب بعد."), "error"); return; }
    setDeck(questions); setIndex(0); setAnswer(""); setChecked(false); setHint(false); setAnswers([]);
    sessionId.current = makeId(); startedAt.current = Date.now(); finishing.current = false;
    // Introduce every new item first; don't reveal due cards before retrieval.
    setPhase(questions.some((q) => !q.word.state) ? "preview" : "question");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const question = deck[index];
  function checkAnswer() {
    if (!question || !answer.trim() || checked) return;
    const isCorrect = gradePracticeAnswer(question.word, question.mode, answer.trim());
    setCorrect(isCorrect); setChecked(true);
    if (!question.retry) {
      setAnswers((all) => [...all, { lessonId: question.word.lessonId, wordIndex: question.word.wordIndex, mode: question.mode, value: answer.trim(), usedHint: hint }]);
      if (!isCorrect) setDeck((all) => [...all, { ...question, id: `${question.id}:retry`, retry: true }]);
    }
  }

  async function finishSession() {
    if (!data || finishing.current) return;
    finishing.current = true;
    setPhase("finished"); setSavedStatus("saving");
    const durationSeconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
    const payload = { sessionId: sessionId.current, answers, durationSeconds };
    const updated = applyLocalPractice(data, answers);
    setData(updated);
    const key = cacheKey(user?.id, focusId);
    await offline.put("meta", { id: key, data: updated, cachedAt: Date.now() }).catch(() => undefined);
    let didSave = false;
    if (user && navigator.onLine) {
      try {
        const response = await fetch("/api/practice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        if (!response.ok) throw new Error("save failed");
        didSave = true;
        setSavedStatus("saved");
        const refresh = await fetch(`/api/practice${focusId ? `?lessonId=${focusId}` : ""}`, { cache: "no-store" });
        if (refresh.ok) {
          const incoming = await refresh.json() as PracticeData;
          setData(incoming);
          await offline.put("meta", { id: key, data: incoming, cachedAt: Date.now() }).catch(() => undefined);
        }
      } catch { /* save in the outbox below */ }
    }
    if (!didSave) {
      try {
        await queueEvent("practice_session", payload.sessionId, "create", payload, user && !user.isGuest ? user.id : undefined);
        setSavedStatus("queued");
      } catch {
        setSavedStatus("error");
      }
    }
  }

  function next() {
    if (index + 1 >= deck.length) { void finishSession(); return; }
    setIndex((n) => n + 1); setAnswer(""); setChecked(false); setCorrect(false); setHint(false);
  }

  const firstCorrect = answers.filter((a) => {
    const word = deck.find((q) => q.word.lessonId === a.lessonId && q.word.wordIndex === a.wordIndex)?.word;
    return word ? gradePracticeAnswer(word, a.mode, a.value) : false;
  }).length;
  const accuracy = data?.stats.reviewed ? Math.round((data.stats.firstTryCorrect / data.stats.reviewed) * 100) : null;
  const focusMode = findFocusMode(data?.stats.modes ?? []);
  const studyLessons = [...new Map((data?.words ?? []).map((w) => [w.lessonId, w])).values()].slice(0, 3);

  if (loading && phase === "overview") return <div className="max-w-6xl mx-auto space-y-5" aria-label={pick("Loading practice", "جارٍ تحميل التدريب")}>
    <div className="skeleton h-8 w-48" /><div className="skeleton h-72 w-full" /><div className="grid md:grid-cols-3 gap-4"><div className="skeleton h-40" /><div className="skeleton h-40" /><div className="skeleton h-40" /></div>
  </div>;

  if (loadError && phase === "overview") return <div className="max-w-xl mx-auto card p-8 text-center">
    <div className="inline-grid place-items-center rounded-2xl w-14 h-14 bg-amber-500/10 text-amber-600 mb-4"><RefreshCw size={24} /></div>
    <h1 className="text-2xl font-black">{pick("Let's get you practicing", "خلّينا نبدأ التدريب")}</h1>
    <p className="muted mt-3 text-sm leading-7">{loadError}</p>
    <div className="flex flex-wrap justify-center gap-2 mt-5"><button onClick={() => void load()} className="btn btn-primary">{pick("Try again", "حاول مرة أخرى")}</button><Link href="/app/learn" className="btn btn-ghost">{pick("Browse lessons", "تصفّح الدروس")}</Link></div>
  </div>;

  if (phase === "preview") return <div className="max-w-3xl mx-auto pop space-y-6">
    <div className="flex items-center justify-between"><button onClick={() => setShowExit(true)} className="btn btn-ghost btn-sm"><X size={16} /> {pick("Exit", "خروج")}</button><span className="text-xs font-bold muted">{pick("STEP 01 / GET READY", "الخطوة ١ / استعد")}</span></div>
    <div><div className="flex items-center gap-2 text-xs font-bold text-violet-600 dark:text-violet-300 uppercase tracking-[.15em]"><Sparkles size={15} /> {pick("A little warm-up", "إحماء بسيط")}</div><h1 className="text-3xl md:text-4xl font-black mt-3">{pick("Meet your new words first.", "اتعرّف على الكلمات الجديدة الأول.")}</h1><p className="muted mt-3 max-w-xl leading-relaxed text-sm">{pick("Look at these new words in context, then try to bring them back from memory. Reviewed words aren't shown here, so you can really test your recall.", "اقرأ الكلمات الجديدة في سياقها، وبعدها جرّب تفتكرها بنفسك. كلمات المراجعة مش بتظهر هنا علشان تختبر تذكّرك بجد.")}</p></div>
    <div className="grid sm:grid-cols-3 gap-3">{deck.filter(({ word }) => !word.state).map(({ word }) => <div key={word.key} className="card p-5 min-h-[194px] flex flex-col">
      <div className="flex items-center justify-between"><span className="text-[10px] font-black tracking-[.16em] uppercase text-violet-500">{word.cefr} · Español</span><button onClick={() => speak(word.es)} className="grid place-items-center h-9 w-9 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-300 hover:bg-violet-500/20" aria-label={pick("Hear the word", "استمع إلى الكلمة")}><Volume2 size={17} /></button></div>
      <div className="font-black text-xl mt-3 break-words" dir="ltr">{word.es}</div><div className="text-sm muted mt-1">{pick(word.en, word.ar)}</div>
      <div className="mt-auto pt-4 text-xs muted leading-relaxed" dir="ltr">{word.example}</div>
    </div>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4 bg-violet-500/5 border border-violet-500/15"><div className="flex items-center gap-3"><span className="grid place-items-center h-10 w-10 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-300"><Brain size={19} /></span><div><div className="font-bold text-sm">{pick("Remember, don't just recognize", "افتكر المعلومة، مش بس شوفها")}</div><div className="text-xs muted mt-1">{pick("Trying to recall is part of learning.", "محاولة التذكّر نفسها جزء من التعلّم.")}</div></div></div><button onClick={() => setPhase("question")} className="btn btn-primary">{pick("I'm ready", "أنا جاهز")} <ArrowRight size={16} className="rtl:rotate-180" /></button></div>
    {showExit && <ExitDialog onCancel={() => setShowExit(false)} onExit={() => { setShowExit(false); setPhase("overview"); }} />}
  </div>;

  if (phase === "question" && question) {
    const translation = pick(question.word.en, question.word.ar);
    const title = question.mode === "meaning" ? pick("What does this mean?", "الكلمة دي معناها إيه؟") : question.mode === "listen" ? pick("Listen and choose the meaning.", "اسمع واختار المعنى الصحيح.") : question.mode === "recall" ? pick("How do you say this in Spanish?", "تقولها إزاي بالإسباني؟") : pick("Complete the sentence.", "كمّل الجملة بالكلمة المناسبة.");
    const hintValue = question.mode === "recall" || question.mode === "context" || question.mode === "listen" ? question.word.es.slice(0, 2) : translation.slice(0, 2);
    return <div className="max-w-3xl mx-auto pop space-y-5">
      <div className="flex items-center gap-3"><button onClick={() => setShowExit(true)} className="grid place-items-center h-10 w-10 rounded-full border border-[var(--border)] bg-[var(--surface)]" aria-label={pick("Exit practice", "الخروج من التدريب")}><X size={18} /></button><div className="flex-1"><div className="flex items-center justify-between text-xs font-bold mb-2"><span>{pick("Your practice", "تدريبك اليوم")}</span><span className="muted">{index + 1} / {deck.length}</span></div><div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all" style={{ width: `${(index / deck.length) * 100}%` }} /></div></div><span className="hidden sm:flex chip"><Zap size={13} /> {answers.filter((a) => !a.usedHint).length}</span></div>
      <div className="card overflow-hidden">
        <div className="p-4 sm:p-6 md:p-9">
          <div className="flex flex-wrap items-center gap-2 mb-5"><span className="inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 text-violet-600 dark:text-violet-300 text-xs font-bold px-3 py-1.5"><Sparkles size={13} /> {pick(modeLabels[question.mode].en, modeLabels[question.mode].ar)}</span><span className="chip">{question.word.cefr}</span>{question.retry && <span className="chip !bg-amber-500/10 !text-amber-600"><RotateCcw size={12} /> {pick("One more try", "محاولة تانية")}</span>}<span className="text-xs muted ms-auto hidden sm:inline">{pick(question.word.lessonTitleEn, question.word.lessonTitleAr)}</span></div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-black leading-snug">{title}</h1>
          <p className="text-sm muted mt-2">{question.mode === "recall" ? pick("Type the expression you learned. Accents are optional.", "اكتب التعبير اللي اتعلمته. مش لازم تكتب علامات النطق.") : question.mode === "context" ? pick("Choose the expression that completes this real example.", "اختار التعبير اللي يكمل المثال من الدرس.") : pick("Take a moment to think before you answer.", "خد لحظة وفكّر قبل ما تجاوب.")}</p>
          <div className="mt-5 sm:mt-6 rounded-2xl border border-violet-500/10 bg-violet-500/[.06] p-4 sm:p-5 md:p-7 flex flex-wrap sm:flex-nowrap items-center gap-3 sm:gap-4">
            {question.mode === "listen" ? <><button onClick={() => speak(question.word.es)} className="grid place-items-center shrink-0 h-14 w-14 rounded-2xl bg-[#5949d8] text-white hover:bg-[#4636bf] shadow-lg shadow-violet-500/20" aria-label={pick("Play Spanish audio", "تشغيل النطق الإسباني")}><Volume2 size={25} /></button><div className="min-w-0 flex-1"><div className="font-bold">{pick("Tap to listen", "اضغط علشان تسمع")}</div><div className="text-xs muted mt-1">{pick("Browser pronunciation · replay anytime", "نطق المتصفح · اسمعها أكثر من مرة")}</div></div><AudioLines className="ms-auto text-violet-400 hidden sm:block" size={34} /></> : <><div className="flex-1 min-w-0"><div className="text-[10px] font-bold uppercase tracking-[.16em] text-violet-500 mb-2">{question.mode === "recall" ? pick("MEANING", "المعنى") : question.mode === "context" ? pick("EXAMPLE", "مثال") : "ESPAÑOL"}</div><div className="text-xl sm:text-2xl md:text-3xl font-black break-words" dir={question.mode === "recall" && lang === "ar" ? "rtl" : "ltr"}>{question.mode === "recall" ? translation : question.mode === "context" ? question.maskedExample : question.word.es}</div></div>{question.mode === "meaning" && <button onClick={() => speak(question.word.es)} className="grid place-items-center shrink-0 h-11 w-11 rounded-xl bg-[var(--surface)] text-violet-600 dark:text-violet-300 border border-[var(--border)]" aria-label={pick("Hear pronunciation", "استمع للنطق")}><Volume2 size={19} /></button>}</>}
          </div>
          {question.mode === "recall" ? <div className="mt-5"><label htmlFor="practice-answer" className="block text-xs font-bold muted mb-2">{pick("Your answer in Spanish", "إجابتك بالإسباني")}</label><input id="practice-answer" autoFocus disabled={checked} value={answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !checked) checkAnswer(); }} placeholder={pick("Type your answer here…", "اكتب الإجابة هنا…")} dir="ltr" className="!py-4 !rounded-xl" autoComplete="off" /></div> : <div role="group" aria-label={pick("Answer choices", "الاختيارات")} className="grid sm:grid-cols-2 gap-3 mt-5">{question.options.map((option, optionIndex) => {
            const label = question.mode === "context" ? option.es : pick(option.en, option.ar);
            const selected = answer === option.key;
            const isAnswer = checked && option.key === question.word.key;
            return <button key={option.key} disabled={checked} aria-pressed={selected} onClick={() => setAnswer(option.key)} className={`flex items-center gap-3 text-start rounded-xl border p-4 min-h-[66px] transition ${isAnswer ? "border-emerald-500 bg-emerald-500/10" : selected ? "border-violet-500 bg-violet-500/10" : "border-[var(--border)] hover:border-violet-400 bg-[var(--surface)]"}`}><span className={`grid place-items-center shrink-0 w-8 h-8 rounded-lg text-xs font-black ${selected || isAnswer ? "bg-violet-500 text-white" : "bg-[var(--surface-2)] muted"}`}>{String.fromCharCode(65 + optionIndex)}</span><span className="font-semibold text-sm leading-snug" dir={question.mode === "context" ? "ltr" : undefined}>{label}</span>{isAnswer && <Check size={16} className="ms-auto text-emerald-600" />}</button>;
          })}</div>}
          {hint && !checked && <div className="mt-4 text-sm rounded-xl bg-amber-500/10 text-amber-800 dark:text-amber-200 p-3 flex items-center gap-2"><Lightbulb size={17} /> {pick(`Starts with “${hintValue}…”`, `بتبدأ بـ «${hintValue}…»`)}</div>}
          {checked && <div aria-live="polite" className={`mt-5 rounded-2xl p-4 md:p-5 ${correct ? "bg-emerald-500/10 border border-emerald-500/20" : "bg-rose-500/10 border border-rose-500/20"}`}>
            <div className={`font-black flex items-center gap-2 ${correct ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>{correct ? <CheckCircle2 size={19} /> : <RotateCcw size={19} />}{correct ? pick("That's right!", "إجابة صح! ممتاز 👏") : pick("Not quite — that's how we learn.", "مش مشكلة، الغلط جزء من التعلّم.")}</div>
            <div className="mt-3 text-sm leading-relaxed"><span className="font-black" dir="ltr">{question.word.es}</span> <span className="muted">· {translation}</span></div>
            <div className="mt-2 flex items-center gap-2"><div className="text-sm muted" dir="ltr">{question.word.example}</div><button onClick={() => speak(question.word.example)} className="shrink-0 grid place-items-center w-8 h-8 rounded-lg bg-[var(--surface)] text-violet-600 dark:text-violet-300" aria-label={pick("Hear the example", "استمع للمثال")}><Volume2 size={15} /></button></div>
            {lang === "en" && question.word.exampleEn && <div className="text-xs muted mt-1">{question.word.exampleEn}</div>}
            <div className="text-xs muted mt-2">{pick("Try saying the example aloud after listening. Pronunciation is not automatically scored.", "اسمع المثال وكرّره بصوتك. النطق هنا مش بيتقيّم آليًا.")}</div>
            {!correct && !question.retry && <p className="text-xs font-bold mt-3 text-rose-600 dark:text-rose-300">{pick("We'll revisit this once more at the end, then schedule it again soon.", "هنرجع للكلمة دي في آخر الجلسة، ونحدد لها مراجعة قريبة.")}</p>}
          </div>}
        </div>
        <div className="border-t border-[var(--border)] px-4 sm:px-6 md:px-9 py-4 flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-2)]/35">
          {!checked ? <><button onClick={() => setHint(true)} disabled={hint} className="inline-flex items-center gap-2 text-sm font-bold muted hover:text-[var(--text)] disabled:opacity-50"><Lightbulb size={17} /> {pick("Need a hint?", "محتاج تلميح؟")}</button><button onClick={checkAnswer} disabled={!answer.trim()} className="btn btn-primary">{pick("Check answer", "تحقق من الإجابة")} <ArrowRight size={16} className="rtl:rotate-180" /></button></> : <><span className="text-xs muted hidden sm:inline">{pick("Learning happens one step at a time.", "كل خطوة بتقرّبك من هدفك.")}</span><button onClick={next} className="btn btn-primary ms-auto">{index + 1 >= deck.length ? pick("Finish session", "أنهِ الجلسة") : pick("Continue", "كمّل")} <ArrowRight size={16} className="rtl:rotate-180" /></button></>}
        </div>
      </div>
      <div className="text-center text-xs muted flex items-center justify-center gap-1.5"><Brain size={14} /> {pick("A little effort now makes the next recall easier.", "محاولة التذكّر بتساعدك تثبّت المعلومة.")}</div>
      {showExit && <ExitDialog onCancel={() => setShowExit(false)} onExit={() => { setShowExit(false); setPhase("overview"); }} />}
    </div>;
  }

  if (phase === "finished") {
    const percentage = answers.length ? Math.round(firstCorrect / answers.length * 100) : 0;
    const wrong = answers.length - firstCorrect;
    return <div className="max-w-2xl mx-auto pop py-4 md:py-8">
      <div className="text-center mb-7"><div className="w-20 h-20 rounded-[28px] mx-auto grid place-items-center bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-xl shadow-violet-500/25"><Sparkles size={38} /></div><div className="text-xs font-black uppercase tracking-[.2em] text-violet-500 mt-6">{pick("SESSION COMPLETE", "اكتملت الجلسة")}</div><h1 className="text-3xl md:text-4xl font-black mt-3">{pick("You showed up for yourself.", "أحسنت! خطوة جديدة لقدّام.")}</h1><p className="muted mt-2 text-sm">{pick("Every thoughtful attempt helps you learn.", "كل محاولة بتقرّبك من التحدث بثقة.")}</p></div>
      <div className="card p-6 md:p-8"><div className="grid grid-cols-3 gap-2 text-center"><div className="rounded-2xl bg-violet-500/5 p-3"><div className="text-2xl md:text-3xl font-black text-violet-600 dark:text-violet-300">{percentage}%</div><div className="text-xs muted mt-1">{pick("first-try accuracy", "من أول محاولة")}</div></div><div className="rounded-2xl bg-emerald-500/5 p-3"><div className="text-2xl md:text-3xl font-black text-emerald-600">{firstCorrect}/{answers.length}</div><div className="text-xs muted mt-1">{pick("correct first time", "إجابة صحيحة")}</div></div><div className="rounded-2xl bg-amber-500/5 p-3"><div className="text-2xl md:text-3xl font-black text-amber-600">{wrong}</div><div className="text-xs muted mt-1">{pick("to revisit", "للمراجعة")}</div></div></div>
        <div className="mt-6 border-t border-[var(--border)] pt-5"><div className="font-black text-sm">{pick("What happens next?", "إيه اللي هيحصل بعد كده؟")}</div><p className="text-sm muted leading-relaxed mt-2">{wrong ? pick("The words you missed are scheduled for review sooner; successful recalls get more time before their next review.", "الكلمات اللي احتاجت مساعدة هترجع للمراجعة أقرب، والكلمات اللي افتكرتها صح هتظهر بعد فترة أطول.") : pick("Your successful recalls are scheduled for a future review. Come back when they're due.", "الكلمات اللي افتكرتها اتحدّد لها موعد مراجعة جديد. ارجع لها لما يحين وقتها.")}</p></div>
        <div className={`flex items-center gap-2 rounded-xl px-3 py-2.5 mt-4 text-xs font-bold ${savedStatus === "error" ? "bg-rose-500/10 text-rose-600" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"}`}>
          {savedStatus === "saving" ? <LoaderCircle size={15} className="animate-spin" /> : savedStatus === "error" ? <CircleHelp size={15} /> : <CheckCircle2 size={15} />}
          {savedStatus === "saving" ? pick("Saving your progress…", "جارٍ حفظ تقدّمك…") : savedStatus === "saved" ? pick("Saved to your account", "تم حفظ التقدّم في حسابك") : savedStatus === "queued" ? pick("Saved on this device; will sync after sign-in and reconnection", "محفوظ على الجهاز؛ هيتزامن بعد تسجيل الدخول والاتصال") : pick("Could not save. Please check your device storage.", "تعذّر الحفظ. تأكد من مساحة التخزين على الجهاز.")}
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-3 mt-6"><button onClick={() => { setPhase("overview"); setIndex(0); }} className="btn btn-primary"><RotateCcw size={16} /> {pick("Practice again", "تدريب جديد")}</button>{data?.nextLesson && <Link href={`/app/lesson/${data.nextLesson.id}`} className="btn btn-ghost"><BookOpen size={16} /> {pick("Continue learning", "كمّل التعلّم")}</Link>}<Link href="/app" className="btn btn-outline">{pick("Dashboard", "لوحة التحكم")}</Link></div>
    </div>;
  }

  return <div className="space-y-7 pop max-w-6xl mx-auto">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><div className="flex items-center gap-2 text-xs font-black tracking-[.16em] text-violet-600 dark:text-violet-300 uppercase"><Sparkles size={14} /> {pick("THE MARTINTO METHOD", "طريقة MARTINTO للتعلّم")}</div><h1 className="text-3xl md:text-[2.45rem] font-black mt-2 tracking-tight">{pick("Make what you learn stick.", "اتعلّم بذكاء، وافتكر أكتر.")}</h1><p className="muted text-sm mt-2 max-w-2xl leading-relaxed">{pick("A little practice every day, shaped around what you know and what needs another look.", "تدريب بسيط كل يوم، بيتظبط حسب اللي ذاكرته والكلمات اللي محتاجة مراجعة.")}</p></div><Link href="/app/learn" className="inline-flex items-center gap-2 text-sm font-bold text-[var(--brand)] hover:underline">{pick("Explore learning path", "مسار التعلّم")} <ArrowRight size={15} className="rtl:rotate-180" /></Link></div>

    {cacheNotice && <div className="rounded-xl px-4 py-3 text-xs font-semibold bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-200">{pick("Using practice saved on this device. New results will sync when you reconnect and sign in.", "بتستخدم التدريب المحفوظ على جهازك. النتائج الجديدة هتتزامن بعد الاتصال وتسجيل الدخول.")}</div>}
    {focusId && <div className="rounded-xl px-4 py-3 text-sm bg-violet-500/10 text-violet-700 dark:text-violet-200 flex flex-wrap justify-between gap-3"><span>{pick("Practicing words from this lesson", "بتتدرّب على كلمات الدرس ده")}: <b>{data?.words[0] ? pick(data.words[0].lessonTitleEn, data.words[0].lessonTitleAr) : ""}</b></span><Link href="/app/practice" className="font-bold underline">{pick("Mix all lessons", "امزج كل الدروس")}</Link></div>}

    <div className="grid lg:grid-cols-[1.5fr_1fr] gap-4">
      <section className="relative overflow-hidden rounded-[24px] bg-[#302966] text-white p-6 md:p-8 min-h-[310px] flex flex-col justify-between shadow-[0_20px_55px_-35px_rgba(59,45,145,.8)]">
        <div aria-hidden className="absolute rounded-full h-72 w-72 bg-[#907ff7]/20 blur-3xl -top-20 -end-10" /><div aria-hidden className="absolute h-44 w-44 rounded-full border border-white/10 -bottom-20 -end-8" /><div aria-hidden className="absolute h-56 w-56 rounded-full border border-white/10 -bottom-24 -end-14" />
        <div className="relative z-10"><div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-bold tracking-wide"><span className="w-1.5 h-1.5 rounded-full bg-emerald-300" /> {pick("YOUR PERSONAL PRACTICE", "تدريب مُصمّم ليك")}</div><div className="mt-6 max-w-md"><h2 className="text-3xl md:text-[2.2rem] leading-tight font-black">{pick("A few minutes today. A stronger memory tomorrow.", "دقايق النهارده.\nثقة أكتر بكرة.")}</h2><p className="text-sm leading-6 text-violet-100/80 mt-3">{pick("Review what matters, practise in different ways, and let your next review find you at the right time.", "راجع المهم، تدرّب بأكتر من طريقة، وسيب علينا ترتيب موعد المراجعة الجاية.")}</p></div></div>
        <div className="relative z-10 flex flex-wrap items-center gap-3 mt-6"><button onClick={start} disabled={!data?.words.length} className="inline-flex items-center justify-center gap-2 rounded-full bg-white text-[#302966] px-6 py-3 text-sm font-black hover:bg-violet-50 transition disabled:opacity-50">{pick("Start your session", "ابدأ جلسة النهارده")} <ArrowRight size={16} className="rtl:rotate-180" /></button><span className="text-xs text-violet-100/80 flex items-center gap-1.5"><Clock3 size={14} /> {length} {pick("questions", "أسئلة")} · {pick("at your pace", "على راحتك")}</span></div>
      </section>
      <section className="card p-6 flex flex-col justify-between"><div><div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-[.14em] muted">{pick("TODAY'S PLAN", "خطتك النهارده")}</span><span className="grid place-items-center w-9 h-9 rounded-xl bg-amber-500/10 text-amber-600"><Target size={18} /></span></div><h2 className="text-xl font-black mt-3">{pick("A little goes a long way.", "خطوات صغيرة، فرق كبير.")}</h2><p className="text-sm muted mt-2 leading-relaxed">{pick("Start with a warm-up, practice from memory, and revisit any tricky words.", "ابدأ بمعاينة، جرّب تفتكر بنفسك، وراجع الكلمات اللي غلطت فيها.")}</p></div>
        <div className="space-y-3 my-5"><PlanStep number="01" title={pick("Preview in context", "شوف الكلمات في سياقها")} detail={pick("A quick warm-up", "إحماء سريع")} /><PlanStep number="02" title={pick("Recall & listen", "افتكر واستمع")} detail={focusMode ? pick(`Extra focus: ${modeLabels[focusMode].en}`, `تركيز إضافي: ${modeLabels[focusMode].ar}`) : pick("A mix of exercise types", "تمارين متنوعة")} /><PlanStep number="03" title={pick("Review what was tricky", "راجع اللي كان صعب")} detail={pick("Feedback as you go", "توضيح بعد كل إجابة")} /></div>
        <div className="border-t border-[var(--border)] pt-4"><div className="text-xs font-bold muted mb-2">{pick("Choose session length", "اختار طول الجلسة")}</div><div className="grid grid-cols-3 gap-2">{[6, 10, 15].map((n) => <button key={n} onClick={() => setLength(n)} aria-pressed={length === n} className={`rounded-xl border px-2 py-2.5 text-xs font-bold transition ${length === n ? "bg-violet-500/10 border-violet-500 text-violet-600 dark:text-violet-300" : "border-[var(--border)] hover:border-violet-400"}`}>{n} {pick("questions", "أسئلة")}</button>)}</div></div>
      </section>
    </div>

    <div className="grid sm:grid-cols-3 gap-4">
      <Metric icon={<RefreshCw size={19} />} iconClass="bg-amber-500/10 text-amber-600" value={String(data?.stats.due ?? 0)} label={pick("ready to review", "كلمة حان وقت مراجعتها")} detail={pick("Scheduled from your answers", "مواعيد مبنية على إجاباتك")} />
      <Metric icon={<Target size={19} />} iconClass="bg-emerald-500/10 text-emerald-600" value={accuracy === null ? "—" : `${accuracy}%`} label={pick("first-try accuracy", "دقة من أول محاولة")} detail={accuracy === null ? pick("Complete a session to see this", "كمّل جلسة علشان تشوفها") : pick(`Across ${data?.stats.reviewed} answers`, `من ${data?.stats.reviewed} إجابة`)} />
      <Metric icon={<Sparkles size={19} />} iconClass="bg-violet-500/10 text-violet-600 dark:text-violet-300" value={String(data?.stats.sessions ?? 0)} label={pick("sessions completed", "جلسة اكتملت")} detail={pick(`${data?.stats.todaySessions ?? 0} today`, `${data?.stats.todaySessions ?? 0} النهارده`)} />
    </div>

    <div className="grid lg:grid-cols-[1.15fr_.85fr] gap-4">
      <section className="card p-6"><div className="flex items-center justify-between mb-1"><div><div className="text-xs uppercase tracking-[.14em] font-black text-violet-500">{pick("MADE FOR YOU", "على مقاسك")}</div><h2 className="font-black text-xl mt-2">{pick("A mix from your journey", "تدريب من رحلتك")}</h2></div><div className="w-11 h-11 rounded-2xl bg-violet-500/10 text-violet-600 dark:text-violet-300 grid place-items-center"><BookOpen size={20} /></div></div><p className="text-sm muted mt-2 leading-relaxed">{pick("We bring together words from your lessons. Due and difficult items come first.", "بنجمع كلمات من دروسك، ونبدأ بالمراجعات المستحقة والكلمات الصعبة.")}</p><div className="mt-5 space-y-2">{studyLessons.map((lesson, i) => <Link key={lesson.lessonId} href={`/app/lesson/${lesson.lessonId}`} className="group flex items-center gap-3 rounded-xl p-3 border border-[var(--border)] hover:border-violet-400 transition"><span className={`w-9 h-9 grid place-items-center rounded-xl text-xs font-black ${i === 0 ? "bg-violet-500/10 text-violet-600 dark:text-violet-300" : i === 1 ? "bg-orange-500/10 text-orange-600" : "bg-emerald-500/10 text-emerald-600"}`}>{lesson.cefr}</span><span className="flex-1 font-semibold text-sm">{pick(lesson.lessonTitleEn, lesson.lessonTitleAr)}</span><ChevronRight size={16} className="muted rtl:rotate-180 group-hover:text-[var(--brand)]" /></Link>)}</div></section>
      <section className="card p-6"><div className="text-xs uppercase tracking-[.14em] font-black text-emerald-600">{pick("A SMARTER ROUTINE", "روتين أذكى")}</div><h2 className="font-black text-xl mt-2">{pick("Why it works", "ليه الطريقة دي مفيدة؟")}</h2><div className="space-y-5 mt-5"><MethodItem icon={<Brain size={17} />} title={pick("Recall, not reread", "افتكر بدل ما تكتفي بالقراءة")} text={pick("Trying to retrieve an answer gives your memory a workout.", "محاولة استرجاع الإجابة بتدرّب الذاكرة على تذكّرها.")} /><MethodItem icon={<Clock3 size={17} />} title={pick("Return at the right time", "راجع على فترات")} text={pick("Words answered incorrectly return sooner; successful ones are spaced out.", "الكلمات اللي غلطت فيها ترجع أسرع، والصحيحة على فترات أطول.")} /><MethodItem icon={<MessageCircle size={17} />} title={pick("Learn from feedback", "اتعلّم من كل إجابة")} text={pick("See the meaning and a real example straight after you answer.", "بعد كل إجابة، شوف المعنى ومثال حقيقي من الدرس.")} /></div></section>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl px-5 py-4 border border-[var(--border)] bg-[var(--surface)] text-xs muted"><span>{pick("Built around spaced practice and retrieval — not a claim of guaranteed fluency.", "مبني على المراجعة المتباعدة والاسترجاع النشط — من غير وعود مضمونة بالطلاقة.")}</span><a className="font-bold text-[var(--brand)] hover:underline" href="https://ies.ed.gov/ncee/wwc/Docs/PracticeGuide/20072004.pdf" target="_blank" rel="noopener noreferrer">{pick("Explore the research ↗", "اقرأ عن الطريقة ↗")}</a></div>
  </div>;
}

function PlanStep({ number, title, detail }: { number: string; title: string; detail: string }) {
  return <div className="flex items-center gap-3"><span className="w-8 h-8 grid place-items-center rounded-full border border-[var(--border)] text-[10px] font-black muted">{number}</span><div><div className="text-sm font-bold">{title}</div><div className="text-xs muted mt-0.5">{detail}</div></div><ChevronRight size={15} className="ms-auto muted rtl:rotate-180" /></div>;
}
function Metric({ icon, iconClass, value, label, detail }: { icon: React.ReactNode; iconClass: string; value: string; label: string; detail: string }) {
  return <div className="card p-5"><div className="flex items-start justify-between"><span className={`w-10 h-10 rounded-xl grid place-items-center ${iconClass}`}>{icon}</span><span className="text-2xl font-black">{value}</span></div><div className="font-bold text-sm mt-4">{label}</div><div className="text-xs muted mt-1">{detail}</div></div>;
}
function MethodItem({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <div className="flex gap-3"><span className="shrink-0 w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-600 grid place-items-center">{icon}</span><div><div className="font-bold text-sm">{title}</div><p className="text-xs muted leading-5 mt-1">{text}</p></div></div>;
}
function ExitDialog({ onCancel, onExit }: { onCancel: () => void; onExit: () => void }) {
  const { pick } = useApp();
  return <div className="fixed inset-0 z-[90] bg-black/50 grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby="exit-practice-title" onClick={onCancel}><div className="card p-6 max-w-sm pop" onClick={(e) => e.stopPropagation()}><h2 id="exit-practice-title" className="font-black text-lg">{pick("Leave this session?", "تخرج من الجلسة؟")}</h2><p className="text-sm muted mt-2 leading-relaxed">{pick("Your answers in this unfinished session won't be saved.", "إجابات الجلسة دي مش هتتحفظ لو خرجت قبل ما تكمّلها.")}</p><div className="flex gap-2 mt-5"><button onClick={onCancel} className="btn btn-primary">{pick("Keep practicing", "كمّل التدريب")}</button><button onClick={onExit} className="btn btn-ghost">{pick("Leave", "خروج")}</button></div></div></div>;
}
