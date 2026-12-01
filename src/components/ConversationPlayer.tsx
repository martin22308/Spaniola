"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, CircleCheck, Lightbulb, LoaderCircle, Mic, MicOff, RotateCcw, Sparkles, Volume2, X } from "lucide-react";
import { useApp } from "@/components/Providers";
import { conversationById, gradeConversationTurn, type Conversation, type ConversationTurn, type LearnerTurn } from "@/lib/conversations";
import { dayKey } from "@/lib/plan";
import { offline, queueEvent } from "@/lib/offline";
import { getOfflineCompletedLessonIds, getOfflineLessonSummaries } from "@/lib/offline-curriculum";
import { computeCefrUnlockMap, type LevelUnlockInfo } from "@/lib/progression";
import { speakText, unlockSpeech } from "@/lib/speech";

type Result = { turn: LearnerTurn; reply: string; grade: "correct" | "close" | "incorrect"; score: number };
type SaveState = "idle" | "saving" | "saved" | "queued" | "error";

type SpeechRecognitionLike = { lang: string; continuous: boolean; interimResults: boolean; start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: (() => void) | null };

export function ConversationPlayer({ id: initialId }: { id?: string }) {
  const { pick, user, online, lang, toast, character } = useApp();
  const pathname = usePathname();
  const [resolvedId, setResolvedId] = useState(initialId ?? "");

  useEffect(() => {
    void Promise.resolve().then(() => {
      const currentPath = typeof window !== "undefined" ? window.location.pathname : pathname ?? "";
      const match = currentPath.match(/\/app\/speak\/([^/]+)/);
      const seg = match?.[1];
      if (seg && seg !== "offline") {
        setResolvedId(decodeURIComponent(seg));
        return;
      }
      if (typeof window !== "undefined") {
        const q = new URLSearchParams(window.location.search).get("id");
        if (q) {
          setResolvedId(q);
          return;
        }
      }
      if (initialId) setResolvedId(initialId);
    });
  }, [pathname, initialId]);

  const conversation: Conversation | undefined = conversationById.get(resolvedId);
  const [phase, setPhase] = useState<"intro" | "chat" | "done">("intro");
  const [step, setStep] = useState(0);
  const [reply, setReply] = useState("");
  const [checked, setChecked] = useState(false);
  const [hint, setHint] = useState(false);
  const [showAnswer, setShowAnswer] = useState(false);
  const [results, setResults] = useState<Result[]>([]);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [listening, setListening] = useState(false);
  const [save, setSave] = useState<SaveState>("idle");
  const [micAvailable, setMicAvailable] = useState(false);
  const [levelGate, setLevelGate] = useState<LevelUnlockInfo | null>(null);
  const [elapsedMinutes, setElapsedMinutes] = useState(1);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!conversation || conversation.level === "A1") {
      void Promise.resolve().then(() => setLevelGate(null));
      return;
    }
    async function verifySpeakUnlock() {
      if (!conversation) return;
      const offlineDone = await getOfflineCompletedLessonIds().catch(() => new Set<number>());
      let summaries: { id: number; cefr: string; published?: boolean; completed?: boolean }[] = [];
      if (online) {
        try {
          const res = await fetch("/api/lessons", { cache: "no-store" });
          if (res.ok) {
            const j = (await res.json()) as { lessons?: typeof summaries };
            summaries = j.lessons ?? [];
          }
        } catch { /* fall back to local */ }
      }
      if (!summaries.length) summaries = await getOfflineLessonSummaries().catch(() => []);
      const unlocks = computeCefrUnlockMap(summaries, offlineDone);
      const info = unlocks[conversation.level];
      setLevelGate(info && !info.unlocked ? info : null);
    }
    void verifySpeakUnlock();
  }, [conversation, online]);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const turns = useMemo<ConversationTurn[]>(() => conversation?.turns ?? [], [conversation]);
  const learnerTurns = useMemo(() => turns.filter((t): t is LearnerTurn => t.role === "you"), [turns]);
  const current = turns[step];
  const totalScore = results.reduce((n, r) => n + r.score, 0);
  const percent = learnerTurns.length ? Math.round((totalScore / learnerTurns.length) * 100) : 0;

  const speak = useCallback((text: string) => {
    if (!text) return;
    unlockSpeech();
    if (!speakText(text, { lang: "es-AR", rate: 0.92, gender: character ?? undefined })) {
      toast(pick("Speech playback isn't available in this browser.", "تشغيل الصوت غير متاح في هذا المتصفح."), "error");
    }
  }, [pick, toast, character]);

  const speakTranslation = useCallback((text: string, langCode: "ar" | "en" = "ar") => {
    if (!text) return;
    unlockSpeech();
    const target = langCode === "ar" ? "ar-SA" : "en-US";
    if (!speakText(text, { lang: target, rate: 0.92 })) {
      toast(pick("Speech playback isn't available in this browser.", "تشغيل الصوت غير متاح في هذا المتصفح."), "error");
    }
  }, [pick, toast]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const Ctor = (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
    if (!Ctor) {
      void Promise.resolve().then(() => setMicAvailable(false));
      return;
    }
    const instance = new Ctor();
    instance.lang = "es-ES"; instance.continuous = false; instance.interimResults = false;
    instance.onresult = (e) => { setReply(e.results[0][0].transcript); setListening(false); };
    instance.onend = () => setListening(false);
    instance.onerror = () => { setListening(false); toast(pick("Microphone unavailable — type your answer instead.", "الميكروفون غير متاح — اكتب إجابتك بدلاً من ذلك."), "error"); };
    recognition.current = instance;
    void Promise.resolve().then(() => setMicAvailable(true));
  }, [pick, toast]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [step, checked, phase]);
  useEffect(() => { if (autoSpeak && current?.role === "tutor" && !checked) speak(current.es); }, [step, autoSpeak, current, checked, speak]);

  function advance() {
    setStep((s) => {
      if (s + 1 >= turns.length) { void finish(); return s; }
      return s + 1;
    });
    setReply(""); setChecked(false); setHint(false); setShowAnswer(false);
  }

  // Partner lines never strand the learner: they display, are read aloud, then move on.
  useEffect(() => {
    if (phase !== "chat" || !current || current.role === "you") return;
    const delay = autoSpeak ? 3000 : 1100;
    const timer = setTimeout(advance, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, phase, current, autoSpeak]);

  if (!resolvedId) {
    return <div className="max-w-3xl mx-auto space-y-4"><div className="skeleton h-10 w-64" /><div className="skeleton h-52 w-full rounded-3xl" /></div>;
  }

  if (!conversation) return <div className="max-w-xl mx-auto card p-10 text-center">
    <div className="text-5xl mb-4">🔍</div>
    <h1 className="font-black text-xl">{pick("Conversation not found", "المحادثة غير موجودة")}</h1>
    <p className="muted text-sm mt-2">{pick("This scenario isn't in the offline library.", "هذا الموقف غير موجود في مكتبة الأوفلاين.")}</p>
    <Link href="/app/speak" className="btn btn-primary mt-5">{pick("Browse conversations", "تصفّح المحادثات")}</Link>
  </div>;

  function checkReply() {
    if (!current || current.role !== "you" || !reply.trim() || checked) return;
    const graded = gradeConversationTurn(current, reply);
    setChecked(true);
    setShowAnswer(false);
    setResults((all) => [...all, { turn: current, reply: reply.trim(), grade: graded.grade, score: graded.score }]);
  }

  const nextTurn = advance;

  async function finish() {
    const day = dayKey(new Date());
    const turnsSpoken = results.length;
    setElapsedMinutes(Math.max(1, Math.round((Date.now() - startedAt.current) / 60000)));
    setPhase("done"); setSave("saving");
    const payload = { conversationId: conversation!.id, day, score: percent, turnsSpoken };
    await offline.put("meta", { id: `speak:${conversation!.id}:${day}`, payload, cachedAt: Date.now() }).catch(() => undefined);
    if (user && !user.isGuest && navigator.onLine) {
      try {
        const res = await fetch("/api/speak", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error("save failed");
        setSave("saved"); return;
      } catch { /* queue for the next sync */ }
    }
    try {
      await queueEvent("conversation_progress", conversation!.id, "create", payload, user && !user.isGuest ? user.id : undefined);
      setSave("queued");
    } catch { setSave("error"); }
  }

  function restart() {
    setPhase("intro"); setStep(0); setReply(""); setChecked(false); setResults([]); setHint(false); setShowAnswer(false); setSave("idle");
  }

  function toggleMic() {
    if (!recognition.current) { toast(pick("Speech recognition isn't supported here. Type your answer instead.", "التعرف على الصوت غير مدعوم هنا. اكتب إجابتك."), "error"); return; }
    if (listening) { recognition.current.stop(); setListening(false); return; }
    setListening(true);
    try { recognition.current.start(); } catch { setListening(false); }
  }

  const learnerIndex = turns.slice(0, step + 1).filter((t) => t.role === "you").length;

  if (conversation && levelGate && !levelGate.unlocked) {
    return (
      <div className="max-w-2xl mx-auto py-8 pop">
        <div className="card p-7 text-center space-y-4 border-amber-500/35 bg-amber-500/5">
          <div className="text-6xl">🔒</div>
          <span className="chip !bg-amber-500/15 !text-amber-700 dark:!text-amber-300">
            {conversation.level} · {pick("Speaking Stage Locked", "محادثة مقفلة")}
          </span>
          <h1 className="text-2xl font-black">
            {pick(
              `Complete ${levelGate.prerequisite} lessons first to unlock ${conversation.level} speaking`,
              `أكمل دروس ${levelGate.prerequisite} أولاً لفتح محادثات ${conversation.level}`,
            )}
          </h1>
          <div className="flex justify-center gap-3 flex-wrap pt-2">
            <Link href="/app/learn" className="btn btn-primary">
              ← {pick(`Finish ${levelGate.prerequisite}`, `أكمل ${levelGate.prerequisite}`)}
            </Link>
            <Link href="/app/speak" className="btn btn-ghost">
              {pick("All Conversations", "كل المحادثات")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "intro") return <div className="max-w-3xl mx-auto space-y-5 pop">
    <Link href="/app/speak" className="inline-flex items-center gap-2 text-sm font-bold text-[var(--brand)]"><ArrowRight size={15} className="rotate-180 rtl:rotate-0" /> {pick("All conversations", "كل المحادثات")}</Link>
    <section className="relative overflow-hidden card p-6 md:p-9">
      <div aria-hidden className="absolute -top-20 -end-20 w-72 h-72 rounded-full bg-emerald-500/10 blur-3xl" />
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2"><span className="text-4xl">{conversation.icon}</span><span className="chip">{conversation.level}</span><span className="chip">⏱ {conversation.minutes} {pick("min", "د")}</span><span className="chip"><Mic size={12} /> {learnerTurns.length} {pick("speaking turns", "دور كلام")}</span><span className="chip !bg-emerald-500/10 !text-emerald-600">↓ {pick("Works offline", "يعمل أوفلاين")}</span><button type="button" onClick={() => speak(conversation.turns.find((t) => t.role === "tutor")?.es ?? "¡Hola!")} className="chip !bg-indigo-500/10 !text-indigo-600 hover:opacity-85 transition">🎧 {pick("Headphone & mic friendly", "يدعم السماعة العادية")}</button></div>
        <h1 className="text-3xl md:text-4xl font-black mt-4">{pick(conversation.situationEn, conversation.situationAr)}</h1>
        <p className="muted mt-2 leading-relaxed">{pick(conversation.settingEn, conversation.settingAr)}</p>
        <div className="mt-6 rounded-2xl soft p-5">
          <div className="text-xs font-black uppercase tracking-wider text-emerald-600 mb-2">{pick("Your goal", "هدفك")}</div>
          <p className="text-sm leading-relaxed">{pick(conversation.goalEn, conversation.goalAr)}</p>
        </div>
        <div className="mt-5">
          <div className="text-xs font-black uppercase tracking-wider muted mb-2">{pick("Key phrases you'll need", "عبارات أساسية ستحتاجها")}</div>
          <div className="grid sm:grid-cols-3 gap-2">{conversation.keyPhrases.map((k) => <div key={k.es} className="text-start rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 hover:border-emerald-400 transition flex flex-col justify-between">
            <div>
              <div className="font-bold text-sm" dir="ltr">{k.es}</div>
              <div className="text-xs muted mt-1">{pick(k.en, k.ar)}</div>
            </div>
            <div className="flex gap-2 mt-2 pt-1 border-t border-[var(--border)]/40">
              <button onClick={() => speak(k.es)} className="btn btn-ghost btn-sm !px-2 !py-0.5 text-[11px]" title="Hear Spanish"><Volume2 size={12} /> {pick("Spanish", "إسباني")}</button>
              <button onClick={() => speakTranslation(pick(k.en, k.ar), lang === "ar" ? "ar" : "en")} className="btn btn-ghost btn-sm !px-2 !py-0.5 text-[11px] text-emerald-600 dark:text-emerald-400" title="Hear translation with headphones"><Volume2 size={12} /> {pick("Translation", "الترجمة")}</button>
            </div>
          </div>)}</div>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button onClick={() => { startedAt.current = Date.now(); setPhase("chat"); }} className="btn btn-primary !px-8 !py-3">{pick("Start the conversation", "ابدأ المحادثة")} <ArrowRight size={16} className="rtl:rotate-180" /></button>
          <label className="inline-flex items-center gap-2 text-xs font-bold muted cursor-pointer"><input type="checkbox" checked={autoSpeak} onChange={(e) => setAutoSpeak(e.target.checked)} className="!w-4 !h-4 accent-emerald-600" /> {pick("Read tutor lines aloud", "اقرأ أدوار المحاور بصوت")}</label>
        </div>
        <p className="text-xs muted mt-4 leading-relaxed">{pick("Tip: say each answer out loud before typing or using the microphone. Production, not recognition, builds fluency.", "نصيحة: انطق إجابتك بصوتك قبل الكتابة أو استخدام الميكروفون. الإنتاج لا التلقّي هو ما يبني الطلاقة.")}</p>
      </div>
    </section>
  </div>;

  if (phase === "done") return <div className="max-w-2xl mx-auto py-6 text-center pop space-y-6">
    <div className={`w-20 h-20 rounded-[28px] mx-auto grid place-items-center text-white shadow-xl ${percent >= 70 ? "bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-500/25" : "bg-gradient-to-br from-amber-500 to-orange-600 shadow-amber-500/25"}`}>{percent >= 70 ? <CircleCheck size={38} /> : <RotateCcw size={34} />}</div>
    <div>
      <div className="text-xs font-black uppercase tracking-[.2em] text-emerald-600">{pick("CONVERSATION COMPLETE", "اكتملت المحادثة")}</div>
      <h1 className="text-3xl font-black mt-3">{percent >= 70 ? pick("You held the conversation.", "أدرت المحادثة بنجاح.") : pick("Good attempt — one more round.", "محاولة جيدة — جولة أخرى.")}</h1>
      <p className="muted text-sm mt-2">{pick(conversation.situationEn, conversation.situationAr)}</p>
    </div>
    <div className="card p-6 text-start">
      <div className="flex items-end justify-between"><div><div className="text-4xl font-black">{percent}%</div><div className="text-xs muted mt-1">{pick("conversation score", "درجة المحادثة")}</div></div><div className="text-end"><div className="text-sm font-bold">{results.filter((r) => r.grade === "correct").length}/{learnerTurns.length}</div><div className="text-xs muted">{pick("natural answers", "إجابة طبيعية")}</div></div></div>
      <div className="progress-track mt-4"><div className="progress-fill !bg-emerald-500" style={{ width: `${percent}%` }} /></div>
      <div className="mt-6 border-t border-[var(--border)] pt-4 space-y-3">
        <div className="text-xs font-black uppercase tracking-wider muted">{pick("Turn-by-turn review", "مراجعة كل دور")}</div>
        {results.map((r, i) => <div key={i} className="rounded-xl soft p-3">
          <div className="flex items-start gap-2"><span className="mt-0.5">{r.grade === "correct" ? "✅" : r.grade === "close" ? "🟡" : "❌"}</span><div className="flex-1 min-w-0">
            <div className="text-xs muted">{pick(r.turn.promptEn, r.turn.promptAr)}</div>
            <div className="text-sm mt-1" dir="ltr">{r.reply}</div>
            {r.grade !== "correct" && <>
              <div className="text-xs mt-2"><b className="text-emerald-600">{pick("More natural:", "الأكثر طبيعية:")}</b> <span dir="ltr">{r.turn.model}</span></div>
              <div className="flex gap-2 mt-2">
                <button onClick={() => speak(r.turn.model)} className="btn btn-ghost btn-sm !px-2"><Volume2 size={13} /> {pick("Hear Spanish", "استمع للإسبانية")}</button>
                <button onClick={() => speakTranslation(pick(r.turn.promptEn, r.turn.promptAr), lang === "ar" ? "ar" : "en")} className="btn btn-ghost btn-sm !px-2 text-emerald-600 dark:text-emerald-400" title="Hear with headphones"><Volume2 size={13} /> {pick("Hear translation", "استمع للترجمة")}</button>
              </div>
            </>}
          </div></div>
        </div>)}
      </div>
      <div className={`flex items-center gap-2 rounded-xl px-3 py-2.5 mt-4 text-xs font-bold ${save === "error" ? "bg-rose-500/10 text-rose-600" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"}`}>
        {save === "saving" ? <LoaderCircle size={15} className="animate-spin" /> : <CircleCheck size={15} />}
        {save === "saving" ? pick("Saving…", "جارٍ الحفظ…") : save === "saved" ? pick("Saved to your account", "تم الحفظ في حسابك") : save === "queued" ? pick("Saved on this device — syncs after sign-in and reconnection", "محفوظ على الجهاز — يتزامن بعد تسجيل الدخول والاتصال") : pick("Could not save. Try again when online.", "تعذّر الحفظ. حاول مجددًا عند توفر الاتصال.")}
      </div>
    </div>
    <div className="flex flex-wrap justify-center gap-3">
      <button onClick={restart} className="btn btn-primary"><RotateCcw size={16} /> {pick("Practise again", "تدرّب مجددًا")}</button>
      <Link href="/app/speak" className="btn btn-ghost">{pick("Another situation", "موقف آخر")}</Link>
      <Link href="/app/plan" className="btn btn-outline"><Sparkles size={16} /> {pick("View 150-day plan", "خطة الـ150 يومًا")}</Link>
    </div>
    <p className="text-xs muted">{pick(`You spoke ${results.length} turns in about ${elapsedMinutes} minutes.`, `تحدّثت ${results.length} دورًا في حوالي ${elapsedMinutes} دقيقة.`)}</p>
  </div>;

  return <div className="max-w-3xl mx-auto space-y-4 pop">
    <div className="flex items-center gap-3">
      <button onClick={() => setPhase("intro")} className="grid place-items-center h-10 w-10 rounded-full border border-[var(--border)] bg-[var(--surface)]" aria-label={pick("Exit conversation", "الخروج من المحادثة")}><X size={18} /></button>
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between text-xs font-bold"><span className="truncate">{conversation.icon} {pick(conversation.situationEn, conversation.situationAr)}</span><span className="muted shrink-0 ms-2">{learnerIndex}/{learnerTurns.length}</span></div>
        <div className="h-2 rounded-full bg-[var(--surface-2)] overflow-hidden mt-1.5"><div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all" style={{ width: `${(step / Math.max(1, turns.length)) * 100}%` }} /></div>
      </div>
      <button onClick={() => setAutoSpeak((v) => !v)} className="btn btn-ghost btn-sm !px-2.5" aria-label={pick("Toggle auto-read", "تشغيل/إيقاف القراءة التلقائية")}><Volume2 size={15} className={autoSpeak ? "text-emerald-500" : "opacity-40"} /></button>
    </div>

    <div className="card overflow-hidden">
      <div className="max-h-[52vh] overflow-auto p-4 md:p-5 space-y-3 bg-[var(--surface-2)]/40">
        {turns.slice(0, step + (checked || current?.role === "tutor" ? 1 : 0)).map((turn, i) => {
          if (turn.role === "tutor") return <div key={i} className="flex justify-start">
            <div className="max-w-[85%] card p-4">
              <div className="text-[10px] uppercase font-black tracking-wider muted mb-1">{pick("Conversation partner", "المحاور")}</div>
              <div className="text-sm font-semibold leading-relaxed" dir="ltr">{turn.es}</div>
              <div className="text-xs muted mt-1.5">{pick(turn.en, turn.ar)}</div>
              <div className="flex flex-wrap items-center gap-2 mt-2">
                <button onClick={() => speak(turn.es)} className="btn btn-ghost btn-sm !px-2"><Volume2 size={13} /> {pick("Spanish", "إسباني")}</button>
                <button onClick={() => speakTranslation(pick(turn.en, turn.ar), lang === "ar" ? "ar" : "en")} className="btn btn-ghost btn-sm !px-2 text-emerald-600 dark:text-emerald-400" title="Listen to translation with headphones"><Volume2 size={13} /> {pick("Translation", "الترجمة بالسماعة")}</button>
              </div>
            </div>
          </div>;
          const result = results[results.length - 1];
          const isCurrent = i === step;
          const shown = isCurrent ? (checked ? { reply, grade: gradeConversationTurn(turn, reply).grade } : null) : result && result.turn === turn ? result : null;
          return <div key={i} className="flex justify-end">
            <div className={`max-w-[85%] rounded-2xl p-4 text-white ${shown && shown.grade === "correct" ? "bg-emerald-600" : shown && shown.grade === "close" ? "bg-amber-600" : shown ? "bg-rose-600" : "bg-[var(--brand)]"}`}>
              <div className="text-[10px] uppercase font-black tracking-wider opacity-70 mb-1">{pick("You", "أنت")}</div>
              {shown ? <><div className="text-sm leading-relaxed" dir="ltr">{shown.reply}</div>{shown.grade !== "correct" && <div className="text-xs mt-2 opacity-90 border-t border-white/25 pt-2" dir="ltr">{pick("Natural:", "الطبيعي:")} {turn.model}</div>}</> : <div className="text-sm opacity-70 italic">{pick("Your turn…", "دورك…")}</div>}
            </div>
          </div>;
        })}
        <div ref={endRef} />
      </div>

      {current?.role === "tutor" && <div className="border-t border-[var(--border)] p-4 md:p-5 flex flex-wrap items-center justify-between gap-3 bg-[var(--surface-2)]/35">
        <span className="text-xs muted flex items-center gap-2"><LoaderCircle size={14} className="animate-spin" /> {pick("Your partner is speaking…", "المحاور يتحدث…")}</span>
        <span className="flex flex-wrap items-center gap-2">
          <button onClick={() => speak(current.es)} className="btn btn-ghost btn-sm"><Volume2 size={15} /> {pick("Spanish", "إسباني")}</button>
          <button onClick={() => speakTranslation(pick(current.en, current.ar), lang === "ar" ? "ar" : "en")} className="btn btn-ghost btn-sm text-emerald-600 dark:text-emerald-400" title="Listen to translation with headphones"><Volume2 size={15} /> {pick("Translation", "الترجمة")}</button>
          <button onClick={advance} className="btn btn-primary btn-sm">{pick("Continue", "متابعة")} <ArrowRight size={15} className="rtl:rotate-180" /></button>
        </span>
      </div>}

      {current?.role === "you" && <div className="border-t border-[var(--border)] p-4 md:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1">
            <div className="text-[10px] font-black uppercase tracking-wider text-emerald-600">{pick("YOUR TURN", "دورك")}</div>
            <p className="text-sm font-bold mt-1 leading-relaxed">{pick(current.promptEn, current.promptAr)}</p>
          </div>
          <span className="chip shrink-0">{conversation.level}</span>
        </div>

        {hint && !checked && <div className="mt-3 rounded-xl bg-amber-500/10 text-amber-800 dark:text-amber-200 p-3 text-xs flex items-start gap-2"><Lightbulb size={15} className="mt-0.5 shrink-0" /><span>{pick(current.hintEn, current.hintAr)}</span></div>}

        <div className="mt-3 flex gap-2">
          <input value={reply} disabled={checked} onChange={(e) => setReply(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !checked) checkReply(); }} placeholder={pick("Say it in Spanish…", "قلها بالإسبانية…")} dir="ltr" className="!rounded-full flex-1" autoComplete="off" />
          {micAvailable ? <button onClick={toggleMic} disabled={checked} className={`btn btn-ghost btn-sm !px-3.5 !rounded-full ${listening ? "!bg-rose-500/15 !text-rose-500" : ""}`} aria-label={listening ? pick("Stop listening", "إيقاف الاستماع") : pick("Speak your answer", "انطق إجابتك")}>{listening ? <MicOff size={17} /> : <Mic size={17} />}</button> : <span className="grid place-items-center h-10 w-10 rounded-full soft text-xs" title={pick("Microphone not supported in this browser", "الميكروفون غير مدعوم في هذا المتصفح")}><MicOff size={16} className="opacity-40" /></span>}
        </div>

        {!checked ? <div className="flex flex-wrap gap-2 mt-3">
          <button onClick={checkReply} disabled={!reply.trim()} className="btn btn-primary"><Check size={16} /> {pick("Check my answer", "تحقق من إجابتي")}</button>
          <button onClick={() => setHint(true)} disabled={hint} className="btn btn-ghost"><Lightbulb size={16} /> {pick("Hint", "تلميح")}</button>
          <button onClick={() => { setShowAnswer(true); setHint(true); }} disabled={showAnswer} className="btn btn-ghost">{pick("Show model answer", "أظهر الإجابة النموذجية")}</button>
          {showAnswer && <span className="text-xs muted self-center" dir="ltr">{current.model}</span>}
        </div> : (() => {
          const graded = gradeConversationTurn(current, reply);
          return <div className={`mt-3 rounded-2xl p-4 ${graded.grade === "correct" ? "bg-emerald-500/10 border border-emerald-500/25" : graded.grade === "close" ? "bg-amber-500/10 border border-amber-500/25" : "bg-rose-500/10 border border-rose-500/25"}`}>
            <div className={`font-black flex items-center gap-2 ${graded.grade === "correct" ? "text-emerald-700 dark:text-emerald-300" : graded.grade === "close" ? "text-amber-700 dark:text-amber-300" : "text-rose-700 dark:text-rose-300"}`}>
              {graded.grade === "correct" ? <><CircleCheck size={18} /> {pick("Natural and correct!", "طبيعي وصحيح!")}</> : graded.grade === "close" ? <><Sparkles size={18} /> {pick("Close — here's the natural form", "قريب — إليك الصيغة الطبيعية")}</> : <><RotateCcw size={18} /> {pick("Let's fix this together", "لنصحّحها معًا")}</>}
            </div>
            <div className="mt-3 rounded-xl bg-[var(--surface)] border border-[var(--border)] p-3">
              <div className="text-[10px] font-black uppercase tracking-wider muted">{pick("Model answer", "الإجابة النموذجية")}</div>
              <div className="font-bold text-sm mt-1" dir="ltr">{current.model}</div>
              <button onClick={() => speak(current.model)} className="btn btn-ghost btn-sm !px-2 mt-2"><Volume2 size={13} /> {pick("Hear it", "استمعها")}</button>
            </div>
            {current.cultureEn && <p className="text-xs muted mt-3 leading-relaxed"><b className="text-[var(--text)]">{pick("Culture note:", "ملاحظة ثقافية:")}</b> {pick(current.cultureEn, current.cultureAr ?? "")}</p>}
            <button onClick={nextTurn} className="btn btn-primary mt-4">{step + 1 >= turns.length ? pick("Finish conversation", "أنهِ المحادثة") : pick("Next", "التالي")} <ArrowRight size={16} className="rtl:rotate-180" /></button>
          </div>;
        })()}
        {micAvailable && <p className="text-[11px] muted mt-3">🎧 {listening ? pick("Listening… speak now into your microphone or headset.", "جارٍ الاستماع… تحدّث الآن عبر الميكروفون أو سماعة الرأس.") : pick("Works with regular headphones, headsets and device mics. Your audio is never recorded or uploaded by MARTINTO.", "يعمل بالسماعة العادية وسماعات الرأس بميكروفون. لا يسجّل MARTINTO صوتك أو يرفعه.")}</p>}
      </div>}
    </div>
  </div>;
}
