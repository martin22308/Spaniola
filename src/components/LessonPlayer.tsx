"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BookOpen, Brain, CheckCircle2, Sparkles, Volume2 } from "lucide-react";
import type { Exercise, LessonContent, WordEntry } from "@/db/schema";
import { useApp } from "@/components/Providers";
import { getArabicGrammarGuide } from "@/lib/grammar-ar";
import {
  formatOptionForArabic,
  translateExercisePromptToAr,
  translateExplanationToAr,
  translateHintToAr,
} from "@/lib/exercise-ar";
import { gradeExercise } from "@/lib/learning";
import { cacheLesson, offline, queueEvent } from "@/lib/offline";
import { getOfflineCompletedLessonIds, getOfflineLesson, getOfflineLessonSummaries } from "@/lib/offline-curriculum";
import { computeCefrUnlockMap, type LevelUnlockInfo } from "@/lib/progression";
import { speakText, unlockSpeech } from "@/lib/speech";

type Lesson = {
  id: number; slug: string; titleEn: string; titleAr: string; summaryEn: string; summaryAr: string;
  cefr: string; minutes: number; objectives: string[]; content: LessonContent; published: boolean;
};

export function LessonPlayer({ lesson: initialLesson }: { lesson?: Lesson }) {
  const { pick, lang, user, online, toast, character } = useApp();
  const pathname = usePathname();
  const [lesson, setLesson] = useState<Lesson | null>(initialLesson ?? null);
  const [phase, setPhase] = useState<"intro" | "quiz" | "done">("intro");
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState<string | string[]>("");
  const [orderIndices, setOrderIndices] = useState<number[]>([]);
  const [checked, setChecked] = useState(false);
  const [right, setRight] = useState(false);
  const [hint, setHint] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [results, setResults] = useState<{ exercise: Exercise; ok: boolean; given: string }[]>([]);
  const [start] = useState(() => Date.now());
  const [savingWord, setSavingWord] = useState<string | null>(null);
  const [levelGate, setLevelGate] = useState<LevelUnlockInfo | null>(null);
  const [grammarAnswers, setGrammarAnswers] = useState<Record<number, number>>({});
  const [showArabicGrammar, setShowArabicGrammar] = useState(true);

  useEffect(() => {
    const currentPath = typeof window !== "undefined" ? window.location.pathname : pathname ?? "";
    const match = currentPath.match(/\/app\/lesson\/([^/]+)/);
    const seg = match?.[1];
    const queryId = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("id") : null;
    const targetId = seg && seg !== "offline" ? decodeURIComponent(seg) : queryId;
    if (targetId && (!initialLesson || String(initialLesson.id) !== targetId)) {
      getOfflineLesson(targetId).then((loaded) => {
        if (loaded) setLesson(loaded);
      }).catch(() => undefined);
    } else if (initialLesson) {
      void Promise.resolve().then(() => setLesson(initialLesson));
    }
  }, [pathname, initialLesson]);

  useEffect(() => {
    if (!lesson) return;
    cacheLesson(lesson as unknown as Record<string, unknown>).catch(() => undefined);

    async function verifyUnlock() {
      if (!lesson || lesson.cefr === "A1") {
        setLevelGate(null);
        return;
      }
      const offlineDone = await getOfflineCompletedLessonIds().catch(() => new Set<number>());
      let summaries: { id: number; cefr: string; published?: boolean; completed?: boolean }[] = [];
      if (online) {
        try {
          const res = await fetch("/api/lessons", { cache: "no-store" });
          if (res.ok) {
            const data = (await res.json()) as { lessons?: typeof summaries };
            summaries = data.lessons ?? [];
          }
        } catch {
          // Fall back to offline curriculum below
        }
      }
      if (!summaries.length) {
        summaries = await getOfflineLessonSummaries().catch(() => []);
      }
      const unlocks = computeCefrUnlockMap(summaries, offlineDone);
      const info = unlocks[lesson.cefr];
      setLevelGate(info && !info.unlocked ? info : null);
    }

    void verifyUnlock();
  }, [lesson, online]);

  const exercises = lesson?.content.exercises ?? [];
  const current = exercises[index];
  const score = exercises.length ? Math.round((correctCount / exercises.length) * 100) : 0;
  const arabicGrammar = useMemo(
    () => (lesson ? getArabicGrammarGuide(lesson.slug, lesson.cefr) : null),
    [lesson],
  );

  const speak = (text: string) => {
    unlockSpeech();
    if (!speakText(text, { lang: "es-AR", rate: 0.92, gender: character ?? undefined })) {
      toast(pick("Speech synthesis is not supported in this browser", "تشغيل الصوت غير مدعوم في هذا المتصفح"), "error");
    }
  };

  async function saveWord(w: WordEntry) {
    if (!lesson) return;
    if (!user || !online) {
      const localId = String(Date.now());
      const payload = { spanish: w.es, arabic: w.ar, english: w.en, partOfSpeech: w.pos, cefr: lesson.cefr, exampleEs: w.example, exampleEn: w.exampleEn, notes: `Saved from ${lesson.cefr}` };
      await offline.put("vocabulary", { ...payload, id: localId, card: null }).catch(() => undefined);
      await queueEvent("vocabulary", w.es, "create", payload, user?.id);
      toast(pick("Saved on this device — will sync when online", "تم الحفظ على الجهاز — سيزامن عند الاتصال"));
      return;
    }
    setSavingWord(w.es);
    const res = await fetch("/api/vocabulary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ spanish: w.es, arabic: w.ar, english: w.en, partOfSpeech: w.pos, cefr: lesson.cefr, exampleEs: w.example, exampleEn: w.exampleEn, notes: `Saved from ${lesson.titleEn}` }) });
    setSavingWord(null);
    toast(res.ok ? pick("Word saved to your vocabulary", "تم حفظ الكلمة في مفرداتك") : pick("Could not save word", "تعذّر حفظ الكلمة"), res.ok ? "ok" : "error");
  }

  function check() {
    if (!current || checked) return;
    const ok = gradeExercise(current, answer);
    setChecked(true); setRight(ok); setHint(false);
    if (ok) setCorrectCount((c) => c + 1);
    setResults((r) => [...r, { exercise: current, ok, given: Array.isArray(answer) ? answer.join(" / ") : answer }]);
  }

  async function finish() {
    if (!lesson) return;
    const minutes = Math.max(1, Math.round((Date.now() - start) / 60000));
    if (user && online) {
      await fetch("/api/progress", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lessonId: lesson.id, score, correct: correctCount, total: exercises.length, minutes }) }).catch(() => undefined);
    } else {
      await queueEvent("progress", String(lesson.id), "create", { score, completed: score >= 60, correct: correctCount, total: exercises.length }, user?.id).catch(() => undefined);
    }
    setPhase("done");
  }

  function next() {
    if (index + 1 >= exercises.length) { finish(); return; }
    setIndex(index + 1); setAnswer(""); setOrderIndices([]); setChecked(false); setRight(false); setHint(false);
  }

  const shuffled = useMemo(() => {
    if (current?.type !== "match") return [];
    const scoreText = (s: string) => {
      let h = 0;
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
      return h;
    };
    return [...current.pairs].map((p) => p.right).sort((a, b) => scoreText(current.id + a) - scoreText(current.id + b));
  }, [current]);

  if (!lesson) {
    return <div className="max-w-3xl mx-auto space-y-4"><div className="skeleton h-10 w-64" /><div className="skeleton h-52 w-full rounded-3xl" /></div>;
  }

  if (levelGate && !levelGate.unlocked) {
    return (
      <div className="max-w-2xl mx-auto py-8 pop">
        <div className="card p-7 md:p-9 text-center space-y-4 border-amber-500/35 bg-amber-500/5">
          <div className="text-6xl">🔒</div>
          <span className="chip !bg-amber-500/15 !text-amber-700 dark:!text-amber-300">
            {lesson.cefr} · {pick("Stage Locked", "مرحلة مقفلة")}
          </span>
          <h1 className="text-2xl font-black">
            {pick(
              `Complete ${levelGate.prerequisite} before starting ${lesson.cefr}`,
              `أكمل مستوى ${levelGate.prerequisite} قبل الانتقال إلى ${lesson.cefr}`,
            )}
          </h1>
          <p className="text-sm muted max-w-md mx-auto">
            {pick(
              "Levels in MARTINTO build sequentially so every grammar pattern and word is mastered before stepping up.",
              "المراحل في MARTINTO مبنية على بعضها بحيث لا يمكنك تجاوز مستوى قبل إتمام المستوى الذي يسبقه بالكامل.",
            )}
          </p>
          <div className="pt-2 flex justify-center gap-3 flex-wrap">
            <Link href="/app/learn" className="btn btn-primary">
              ← {pick(`Back to ${levelGate.prerequisite} Lessons`, `العودة لدروس ${levelGate.prerequisite}`)}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (phase === "intro") return <div className="space-y-6 pop">
    <Link href="/app/learn" className="text-sm font-bold text-[var(--brand)]">← {pick("Learning path", "مسار التعلّم")}</Link>
    <section className="card p-6 md:p-9 relative overflow-hidden">
      <div className="absolute -top-20 -end-20 w-72 h-72 rounded-full bg-indigo-500/10 blur-3xl" />
      <div className="relative">
        <div className="flex flex-wrap gap-2"><span className="chip">{lesson.cefr}</span><span className="chip">⏱ {lesson.minutes} {pick("min", "دقيقة")}</span><span className="chip">✏️ {exercises.length} {pick("exercises", "تمرين")}</span>{lesson.published ? <span className="chip !bg-emerald-500/10 !text-emerald-600">✓ {pick("Published", "منشور")}</span> : <span className="chip !bg-amber-500/10 !text-amber-600">{pick("Preview lesson", "درس تجريبي")}</span>}</div>
        <h1 className="text-3xl md:text-4xl font-black mt-4">{pick(lesson.titleEn, lesson.titleAr)}</h1>
        <p className="muted mt-2">{pick(lesson.summaryEn, lesson.summaryAr)}</p>
        <div className="mt-6 rounded-2xl soft p-5">
          <h2 className="font-bold text-sm mb-3">{pick("Learning objectives", "أهداف الدرس")}</h2>
          <ul className="space-y-2">{lesson.objectives.map((o) => <li key={o} className="text-sm flex gap-2"><span className="text-emerald-500">✓</span>{pick(o, o)}</li>)}</ul>
        </div>
        <button onClick={() => setPhase("quiz")} className="btn btn-primary mt-6 !px-8 !py-3">{pick("Start lesson", "ابدأ الدرس")} →</button>
      </div>
    </section>

    <div className="grid lg:grid-cols-2 gap-5">
      <section className="card p-6">
        <h2 className="font-black text-lg mb-4 flex items-center gap-2"><BookOpen size={18} className="text-[var(--brand)]" /> {pick("Context dialogue", "حوار السياق")}</h2>
        <div className="space-y-3">{lesson.content.dialogue.map((line, i) => <div key={i} className="rounded-2xl soft p-4">
          <div className="flex justify-between gap-3"><span className="text-xs font-black text-[var(--brand)]">{line.speaker}</span><button onClick={() => speak(line.es)} className="btn btn-ghost btn-sm !px-2" aria-label="Play audio"><Volume2 size={14} /></button></div>
          <div className="font-bold mt-1 text-start" dir="ltr">{line.es}</div>
          <div className="text-xs muted mt-1">{line.ar} · <span className="opacity-80">{line.en}</span></div>
        </div>)}</div>
      </section>
      <div className="space-y-5">
        <section className="card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-black text-lg flex items-center gap-2"><Brain size={18} className="text-[var(--brand)]" /> {pick("Grammar Lab", "شرح القواعد بالعربي والإسباني")}</h2>
            <button
              type="button"
              onClick={() => setShowArabicGrammar((v) => !v)}
              className="btn btn-ghost btn-sm"
            >
              {showArabicGrammar ? pick("Hide Arabic breakdown", "إخفاء الشرح بالعربي") : pick("Show Arabic explanation", "عرض الشرح بالعربي")}
            </button>
          </div>

          <div>
            <h3 className="font-bold text-sm text-[var(--brand)]" dir="ltr">{lesson.content.grammar.title}</h3>
            {arabicGrammar && (
              <div className="font-black text-sm mt-1 text-[var(--text)]" dir="rtl">
                {arabicGrammar.titleAr}
              </div>
            )}
          </div>

          {showArabicGrammar && arabicGrammar && (
            <div className="rounded-2xl border border-[var(--brand)]/25 bg-[var(--brand)]/8 p-4 space-y-3" dir="rtl">
              <div className="text-xs font-black text-[var(--brand)] flex items-center gap-1.5">
                <Sparkles size={14} /> الشرح المبسط بالعربية لفهم القاعدة الإسبانية:
              </div>
              <p className="text-sm leading-relaxed">{arabicGrammar.explanationAr}</p>
              {arabicGrammar.points.length > 0 && (
                <div className="grid gap-2 pt-1">
                  {arabicGrammar.points.map((pt) => (
                    <div key={pt.es} className="rounded-xl bg-[var(--surface)] border border-[var(--border)] px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[var(--brand)]" dir="ltr">{pt.es}</span>
                      <span className="muted">{pt.ar}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {lang !== "ar" && <p className="text-xs sm:text-sm muted leading-relaxed" dir="ltr">{lesson.content.grammar.explanation}</p>}
          <div className="space-y-2">{lesson.content.grammar.examples.map((ex) => <button key={ex} onClick={() => speak(ex)} className="flex items-center justify-between w-full text-start soft rounded-xl px-3 py-2 text-sm hover:border-[var(--brand)] border border-transparent transition" dir="ltr"><span>{ex}</span><Volume2 size={14} className="shrink-0 text-[var(--brand)]" /></button>)}</div>

          {arabicGrammar && arabicGrammar.drills.length > 0 && (
            <div className="border-t border-[var(--border)] pt-4 space-y-3">
              <div className="font-black text-sm flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-500" />
                <span>{pick("Quick Grammar Practice Drills", "تدريبات فورية على هذه القاعدة")}</span>
              </div>
              {arabicGrammar.drills.map((drill, dIdx) => {
                const chosen = grammarAnswers[dIdx];
                return (
                  <div key={dIdx} className="rounded-2xl border border-[var(--border)] p-3.5 space-y-2.5">
                    <div className="text-xs sm:text-sm font-bold">{pick(drill.promptEn, drill.promptAr)}</div>
                    <div className="grid gap-1.5">
                      {drill.options.map((opt, oIdx) => {
                        const isPicked = chosen === oIdx;
                        const isCorrect = oIdx === drill.correctIndex;
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => setGrammarAnswers((prev) => ({ ...prev, [dIdx]: oIdx }))}
                            className={`rounded-xl border px-3 py-2 text-start text-xs sm:text-sm font-semibold transition ${
                              chosen !== undefined
                                ? isCorrect
                                  ? "border-emerald-500 bg-emerald-500/15"
                                  : isPicked
                                    ? "border-rose-500 bg-rose-500/15"
                                    : "border-[var(--border)] opacity-75"
                                : "border-[var(--border)] hover:border-[var(--brand)]"
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                    {chosen !== undefined && (
                      <div className="text-xs rounded-xl soft px-3 py-2">
                        {chosen === drill.correctIndex ? "✅ " : "💡 "}
                        {pick(drill.whyEn, drill.whyAr)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>

    <section className="card p-6">
      <h2 className="font-black text-lg mb-1">📚 {pick("Vocabulary", "المفردات")}</h2>
      <p className="text-xs muted mb-4">{pick("Tap the speaker to hear native-style pronunciation. Save words for spaced review.", "اضغط على السماعة لسماع النطق. احفظ الكلمات للمراجعة المتباعدة.")}</p>
      <div className="grid sm:grid-cols-2 gap-2">
        {lesson.content.vocabulary.map((w) => <div key={w.es} className="flex items-center gap-2 rounded-2xl border border-[var(--border)] p-3">
          <button onClick={() => speak(w.es)} className="btn btn-ghost btn-sm !px-2">🔊</button>
          <div className="flex-1 min-w-0"><div className="font-bold text-sm" dir="ltr">{w.es}</div><div className="text-xs muted">{pick(w.en, w.ar)} · <span className="italic">{w.pos}</span></div></div>
          <button onClick={() => saveWord(w)} disabled={savingWord === w.es} className="btn btn-ghost btn-sm !px-2" title="Save word">＋</button>
        </div>)}
      </div>
    </section>

    <section className="card p-6">
      <h2 className="font-black text-lg mb-4">💬 {pick("Useful phrases", "عبارات مفيدة")}</h2>
      <div className="grid sm:grid-cols-2 gap-2">{lesson.content.phrases.map((ph) => <div key={ph.es} className="soft rounded-2xl p-3 flex gap-2 items-start">
        <button onClick={() => speak(ph.es)} className="btn btn-ghost btn-sm !px-2">🔊</button>
        <div><div className="font-bold text-sm" dir="ltr">{ph.es}</div><div className="text-xs muted mt-1">{pick(ph.en, ph.ar)}</div></div>
      </div>)}</div>
    </section>
  </div>;

  if (phase === "done") return <div className="max-w-2xl mx-auto py-10 text-center pop">
    <div className="text-7xl mb-5">{score >= 60 ? "🎉" : "💪"}</div>
    <h1 className="text-3xl font-black">{score >= 60 ? pick("Lesson complete!", "أكملت الدرس!") : pick("Good effort — review and try again", "جهد جيد — راجع وأعد المحاولة")}</h1>
    <p className="muted mt-2">{correctCount}/{exercises.length} {pick("correct answers", "إجابة صحيحة")}</p>
    <div className="card p-7 mt-7 text-start">
      <div className="flex items-center justify-between mb-3"><span className="font-black text-4xl">{score}%</span><span className="chip">{score >= 60 ? "✓ " + pick("Passed", "ناجح") : pick("Keep going", "واصل")}</span></div>
      <div className="progress-track mb-6"><div className="progress-fill" style={{ width: `${score}%` }} /></div>
      <h2 className="font-bold mb-3">{pick("Review your answers", "راجع إجاباتك")}</h2>
      <div className="space-y-2 max-h-72 overflow-auto">{results.map((r, i) => {
        const rawP = r.exercise.type === "read" ? r.exercise.question : r.exercise.type === "match" ? r.exercise.prompt : "prompt" in r.exercise ? r.exercise.prompt : "Exercise";
        const shownP = lang === "ar" ? translateExercisePromptToAr(rawP, lesson.content.vocabulary, lesson.content.phrases) : rawP;
        return <div key={i} className="rounded-xl soft p-3 text-sm">
          <div className="flex gap-2"><span>{r.ok ? "✅" : "❌"}</span><span className="flex-1">{shownP}</span></div>
          {!r.ok && <div className="text-xs muted mt-1">{pick("Correct:", "الصحيح:")} {"answer" in r.exercise ? displayOption(r.exercise.answer) : r.exercise.pairs.map((p) => `${p.left}=${displayOption(p.right)}`).join(", ")}</div>}
        </div>;
      })}</div>
    </div>
    <div className="flex gap-3 justify-center mt-6 flex-wrap">
      <Link href="/app" className="btn btn-primary">{pick("Back to dashboard", "العودة للوحة التحكم")}</Link>
      <button onClick={() => { setPhase("intro"); setIndex(0); setAnswer(""); setOrderIndices([]); setChecked(false); setCorrectCount(0); setResults([]); }} className="btn btn-ghost">{pick("Study again", "أعد الدراسة")}</button>
      <Link href={`/app/practice?lessonId=${lesson.id}`} className="btn btn-outline">✦ {pick("Practice these words", "تدرّب على كلمات الدرس")}</Link>
      <Link href="/app/vocabulary" className="btn btn-outline">{pick("Review vocabulary", "راجع المفردات")}</Link>
    </div>
    {!user && <p className="text-xs muted mt-4">{pick("Guest progress was saved on this device. Sign in to sync it.", "تم حفظ تقدّم الضيف على الجهاز. سجّل الدخول للمزامنة.")}</p>}
  </div>;

  if (!current) return <div className="card p-8 text-center">{pick("This lesson has no exercises yet.", "لا توجد تمارين في هذا الدرس بعد.")}</div>;

  const rawPrompt = current.type === "read" ? current.question : current.prompt;
  const prompt = lang === "ar"
    ? translateExercisePromptToAr(rawPrompt, lesson.content.vocabulary, lesson.content.phrases)
    : rawPrompt;
  const rawHint = "hint" in current ? current.hint : undefined;
  const hintText = rawHint && lang === "ar" ? translateHintToAr(rawHint) : rawHint;
  const explanationText = lang === "ar"
    ? translateExplanationToAr(current.explanation, lesson.content.vocabulary, lesson.content.phrases)
    : current.explanation;
  const displayOption = (opt: string) =>
    lang === "ar" ? formatOptionForArabic(opt, lesson.content.vocabulary, lesson.content.phrases) : opt;
  const interchangeable = (value: string) => (Array.isArray(answer) ? answer.includes(value) : answer === value);
  const toggleTokenIndex = (idx: number) => {
    if (current.type !== "order") return;
    const nextIdx = orderIndices.includes(idx) ? orderIndices.filter((i) => i !== idx) : [...orderIndices, idx];
    setOrderIndices(nextIdx);
    setAnswer(nextIdx.map((i) => current.tokens[i]));
  };

  return <div className="max-w-3xl mx-auto space-y-5 pop">
    <div className="flex items-center gap-3">
      <Link href={`/app/lesson/${lesson.id}`} onClick={(e) => { e.preventDefault(); setPhase("intro"); }} className="btn btn-ghost btn-sm shrink-0">←</Link>
      <div className="flex-1 min-w-0"><div className="flex justify-between gap-2 text-xs font-bold mb-1"><span className="truncate">{pick(lesson.titleEn, lesson.titleAr)}</span><span className="shrink-0">{index + 1} / {exercises.length}</span></div><div className="progress-track"><div className="progress-fill" style={{ width: `${((index + (checked ? 1 : 0)) / exercises.length) * 100}%` }} /></div></div>
    </div>

    <div className={`card p-4 sm:p-6 md:p-8 ${checked ? (right ? "border-emerald-500/60" : "border-rose-500/60") : ""}`}>
      <div className="flex items-center justify-between mb-4"><span className="chip uppercase">{current.type}</span><span className="text-xs muted">{pick("Earn XP for every answer", "اكسب نقاطاً عن كل إجابة")}</span></div>
      <h2 className="text-xl md:text-2xl font-black leading-snug">{prompt}</h2>

      {current.type === "read" && <div className="mt-4 rounded-2xl soft p-4 text-sm leading-relaxed" dir="ltr" style={{ textAlign: "start" }}>{current.passage}</div>}
      {current.type === "listen" && <div className="mt-4"><button onClick={() => speak(current.audioText)} className="btn btn-primary">🔊 {pick("Play audio", "شغّل الصوت")}</button><p className="text-xs muted mt-2">{pick("Use browser text-to-speech; tap again to replay.", "استخدم النطق الآلي للمتصفح؛ اضغط مرة أخرى لإعادة التشغيل.")}</p></div>}

      {(current.type === "mcq" || current.type === "listen" || current.type === "read") && <div className="grid sm:grid-cols-2 gap-2 mt-5">
        {current.options.map((o) => <button key={o} disabled={checked} onClick={() => setAnswer(o)} className={`rounded-2xl border p-4 text-start font-semibold transition ${interchangeable(o) ? "border-[var(--brand)] bg-indigo-500/10" : "border-[var(--border)] hover:border-[var(--brand)]"}`}>{displayOption(o)}</button>)}
      </div>}

      {(current.type === "blank" || current.type === "translate" || current.type === "correct") && <input key={current.id} autoFocus disabled={checked} value={Array.isArray(answer) ? "" : answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => e.key === "Enter" && check()} className="mt-5 !py-4 !text-lg" dir="ltr" placeholder={current.type === "translate" ? pick("Type the Spanish translation…", "اكتب الترجمة الإسبانية…") : pick("Type your answer…", "اكتب إجابتك بالإسبانية…")} />}

      {current.type === "match" && <div className="mt-5 space-y-2.5">
        {current.pairs.map((pair, i) => <div key={pair.left} className="flex flex-col sm:flex-row sm:items-center gap-2">
          <span className="sm:flex-1 rounded-xl soft p-3 font-bold text-sm" dir="ltr">{pair.left}</span>
          <select disabled={checked} value={Array.isArray(answer) ? answer[i] ?? "" : ""} onChange={(e) => { const arr = Array.isArray(answer) ? [...answer] : current.pairs.map(() => ""); arr[i] = e.target.value; setAnswer(arr); }} className="sm:flex-1 !py-3">
            <option value="">—</option>{shuffled.map((s) => <option key={s} value={s}>{displayOption(s)}</option>)}
          </select>
        </div>)}
      </div>}

      {current.type === "order" && <div className="mt-5">
        <div className="min-h-[64px] rounded-2xl border border-dashed border-[var(--border)] p-3 flex flex-wrap gap-2 items-center" dir="ltr">
          {orderIndices.length ? orderIndices.map((tokenIdx) => <button key={`sel-${tokenIdx}`} disabled={checked} onClick={() => toggleTokenIndex(tokenIdx)} className="chip !py-2 !px-3 !bg-indigo-500/15 !text-[var(--brand)]">{current.tokens[tokenIdx]}</button>) : <span className="text-sm muted">{pick("Tap the words below to build the sentence", "اضغط على الكلمات أدناه لتكوين الجملة")}</span>}
        </div>
        <div className="flex flex-wrap gap-2 mt-3" dir="ltr">{current.tokens.map((t, i) => <button key={`bank-${i}`} disabled={checked || orderIndices.includes(i)} onClick={() => toggleTokenIndex(i)} className="btn btn-ghost btn-sm">{t}</button>)}</div>
      </div>}

      {hintText && !checked && hint && <div className="mt-4 rounded-xl bg-amber-500/10 p-3 text-sm">💡 {hintText}</div>}
      {!checked && <div className="flex gap-2 mt-5 flex-wrap">
        <button onClick={check} disabled={current.type === "match" ? !Array.isArray(answer) || answer.filter(Boolean).length !== current.pairs.length : current.type === "order" ? !Array.isArray(answer) || !answer.length : !answer} className="btn btn-primary">{pick("Check answer", "تحقق من الإجابة")}</button>
        {hintText && <button onClick={() => setHint(true)} className="btn btn-ghost">💡 {pick("Hint", "تلميح")}</button>}
        {"audioText" in current && <button onClick={() => speak(current.audioText)} className="btn btn-ghost">🔊</button>}
      </div>}

      {checked && <div className={`mt-5 rounded-2xl p-4 ${right ? "bg-emerald-500/10" : "bg-rose-500/10"}`}>
        <div className="font-black">{right ? `✅ ${pick("Correct!", "صحيح!")}` : `❌ ${pick("Not quite", "ليس تماماً")}`}</div>
        <p className="text-sm muted mt-1">{explanationText}</p>
        {!right && "answer" in current && <div className="text-sm mt-2">{pick("Answer:", "الإجابة:")} <b dir="ltr">{displayOption(current.answer)}</b></div>}
        <button onClick={next} className="btn btn-primary mt-4">{index + 1 === exercises.length ? pick("Finish lesson", "أنه الدرس") : pick("Next question", "السؤال التالي")} →</button>
      </div>}
    </div>
  </div>;
}
