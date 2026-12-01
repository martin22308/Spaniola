"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/Providers";
import { Equalizer3D, Tilt3D } from "@/components/Tilt3D";
import { loadGamificationState, recordPodcastMastery } from "@/lib/gamification";
import { normalizeAnswer } from "@/lib/learning";
import { getPodcastEpisode, PODCAST_EPISODES, type PodcastEpisode } from "@/lib/podcast";
import { getPodcastUnlockState } from "@/lib/progression";
import {
  isSpeechRecognitionSupported,
  speakText,
  startSpanishRecognition,
  stopSpeaking,
  unlockSpeech,
  type RecognitionHandle,
} from "@/lib/speech";

type StageKey = "transfer" | "coffeebreak" | "dialogue" | "pimsleur" | "verify";

const STAGES: { key: StageKey; icon: string; en: string; ar: string }[] = [
  { key: "transfer", icon: "🧠", en: "1. Deduce", ar: "1. استنتج" },
  { key: "coffeebreak", icon: "☕", en: "2. Breakdown", ar: "2. الشرح" },
  { key: "dialogue", icon: "🇦🇷", en: "3. Dialogue", ar: "3. الحوار" },
  { key: "pimsleur", icon: "🎙️", en: "4. Recall", ar: "4. الاسترجاع" },
  { key: "verify", icon: "✓", en: "5. Verify", ar: "5. التقييم" },
];

export function PodcastPlayer({ id }: { id?: string }) {
  const { pick, toast, character } = useApp();
  const [resolvedId, setResolvedId] = useState<string>(id ?? "");
  const [stage, setStage] = useState<StageKey>("transfer");
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [rate, setRate] = useState<number>(0.92);
  const [showTranslations, setShowTranslations] = useState(true);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [playingAll, setPlayingAll] = useState(false);

  // Pimsleur state
  const [drillIdx, setDrillIdx] = useState(0);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [drillInput, setDrillInput] = useState("");
  const [drillVerified, setDrillVerified] = useState<Record<string, boolean>>({});
  const [listeningMic, setListeningMic] = useState(false);

  // Verification 4-mode gate state
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, number>>({});
  const [produceInputs, setProduceInputs] = useState<Record<string, string>>({});
  const [submittedExam, setSubmittedExam] = useState<{ score: number; passed: boolean } | null>(null);
  const [masteredIds, setMasteredIds] = useState<string[] | null>(null);

  const stopSeqRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const recRef = useRef<RecognitionHandle | null>(null);

  useEffect(() => {
    void loadGamificationState().then((s) => setMasteredIds(s.masteredPodcasts));
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => {
      if (id) {
        setResolvedId(id);
        return;
      }
      if (typeof window !== "undefined") {
        const segs = window.location.pathname.split("/").filter(Boolean);
        const last = segs[segs.length - 1] ?? "";
        setResolvedId(last && last !== "offline" ? last : PODCAST_EPISODES[0].id);
      }
    });
  }, [id]);

  useEffect(() => {
    return () => {
      stopSeqRef.current = true;
      stopSpeaking();
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      recRef.current?.stop();
    };
  }, []);

  const episode: PodcastEpisode | null = useMemo(
    () => getPodcastEpisode(resolvedId) ?? (resolvedId ? PODCAST_EPISODES[0] : null),
    [resolvedId],
  );

  function stopAudioNow() {
    stopSeqRef.current = true;
    setPlayingAll(false);
    setActiveLine(null);
    stopSpeaking();
  }

  function speakerGender(speaker?: string): "boy" | "girl" {
    if (speaker?.includes("Mateo") || speaker?.includes("Tomás")) return "boy";
    if (speaker?.includes("Camila") || speaker?.includes("Sofía")) return "girl";
    return character ?? "girl";
  }

  function playLine(text: string, lineIndex?: number, genderOverride?: "boy" | "girl") {
    unlockSpeech();
    stopSeqRef.current = true;
    setPlayingAll(false);
    if (typeof lineIndex === "number") setActiveLine(lineIndex);
    speakText(text, {
      lang: "es-AR",
      rate,
      preferRioplatense: true,
      gender: genderOverride ?? character ?? undefined,
      onEnd: () => {
        if (typeof lineIndex === "number") setActiveLine((cur) => (cur === lineIndex ? null : cur));
      },
    });
  }

  function playDialogueSequence(ep: PodcastEpisode) {
    unlockSpeech();
    stopSeqRef.current = false;
    setPlayingAll(true);

    const step = (idx: number) => {
      if (stopSeqRef.current || idx >= ep.notesDialogue.length) {
        setPlayingAll(false);
        setActiveLine(null);
        return;
      }
      setActiveLine(idx);
      const line = ep.notesDialogue[idx];
      speakText(line.es, {
        lang: "es-AR",
        rate,
        preferRioplatense: true,
        gender: speakerGender(line.speaker),
        onEnd: () => {
          if (!stopSeqRef.current) {
            window.setTimeout(() => step(idx + 1), 450);
          }
        },
        onError: () => {
          setPlayingAll(false);
          setActiveLine(null);
        },
      });
    };

    step(0);
  }

  function startPimsleurTimer(seconds: number) {
    unlockSpeech();
    if (timerRef.current !== null) window.clearInterval(timerRef.current);
    setCountdown(seconds);
    timerRef.current = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev === null || prev <= 1) {
          if (timerRef.current !== null) window.clearInterval(timerRef.current);
          timerRef.current = null;
          if (episode) {
            const current = episode.pimsleurDrills[drillIdx];
            if (current) {
              speakText(current.targetEs, { lang: "es-AR", rate, preferRioplatense: true, gender: character ?? undefined });
            }
          }
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  }

  function triggerMic(onText: (value: string) => void) {
    unlockSpeech();
    if (!isSpeechRecognitionSupported()) {
      toast(
        pick("Voice mic is not available in this browser — type your answer below.", "الميكروفون غير مدعوم في هذا المتصفح — اكتب إجابتك بالأسفل."),
        "error",
      );
      return;
    }
    setListeningMic(true);
    recRef.current = startSpanishRecognition({
      lang: "es-AR",
      onResult: (text) => {
        onText(text);
        setListeningMic(false);
      },
      onError: () => {
        setListeningMic(false);
        toast(pick("Could not hear audio cleanly — try again or type below.", "لم نلتقط الصوت بوضوح — أعد المحاولة أو اكتب الإجابة."), "error");
      },
      onEnd: () => setListeningMic(false),
    });
  }

  function checkPimsleurAnswer(ep: PodcastEpisode) {
    const drill = ep.pimsleurDrills[drillIdx];
    if (!drill) return;
    const clean = normalizeAnswer(drillInput);
    const ok = clean.length >= 2 && drill.accepted.some((a) => clean === normalizeAnswer(a) || clean.includes(normalizeAnswer(a)));
    if (ok) {
      setDrillVerified((v) => ({ ...v, [drill.id]: true }));
      speakText(drill.targetEs, { lang: "es-AR", rate, preferRioplatense: true, gender: character ?? undefined });
      toast(pick("¡Perfecto! Spoken recall verified.", "ممتاز! تم التحقق من استرجاعك."));
    } else {
      toast(pick(`Try matching: ${drill.targetEs}`, `جرّب مطابقة العبارة: ${drill.targetEs}`), "error");
    }
  }

  async function submitMasteryGate(ep: PodcastEpisode) {
    unlockSpeech();
    let correct = 0;
    const total = ep.comprehensionChecks.length;

    for (const q of ep.comprehensionChecks) {
      if (q.mode === "produce") {
        const clean = normalizeAnswer(produceInputs[q.id] ?? "");
        const ok = clean.length >= 2 && q.accepted.some((a) => clean === normalizeAnswer(a) || clean.includes(normalizeAnswer(a)));
        if (ok) correct++;
      } else {
        if (mcqAnswers[q.id] === q.correctIndex) correct++;
      }
    }

    const score = Math.round((correct / total) * 100);
    const passed = score >= 75;
    setSubmittedExam({ score, passed });

    const res = await recordPodcastMastery({
      episodeId: ep.id,
      score,
      xpReward: ep.xpReward,
    });

    if (passed) {
      toast(pick(`Episode Mastered (${score}%)! +${res.gainedXp} XP`, `تم إتقان الحلقة (${score}%)! +${res.gainedXp} نقطة خبرة`));
      for (const b of res.newlyUnlocked) {
        toast(`${b.icon} ${pick("New badge:", "شارة جديدة:")} ${pick(b.titleEn, b.titleAr)}`);
      }
    } else {
      toast(
        pick(`Score ${score}% — review feedback below and aim for 75%+!`, `الدرجة ${score}% — راجع الملاحظات بالأسفل وحقق 75%+ لإتقان الحلقة!`),
        "error",
      );
    }
  }

  if (!episode) {
    return <div className="card p-8 text-center muted">{pick("Loading offline episode...", "جاري تحميل الحلقة...")}</div>;
  }

  const unlockInfo = masteredIds ? getPodcastUnlockState(episode.id, masteredIds) : { unlocked: true, prerequisiteEpisodeId: null, prerequisiteNumber: null };
  if (!unlockInfo.unlocked) {
    return (
      <div className="max-w-2xl mx-auto py-8 pop">
        <div className="card p-7 text-center space-y-4 border-amber-500/35 bg-amber-500/5">
          <div className="text-6xl">🔒</div>
          <span className="chip !bg-amber-500/15 !text-amber-700 dark:!text-amber-300">
            {episode.cefr} · {pick("Episode Locked", "الحلقة مقفلة")}
          </span>
          <h1 className="text-2xl font-black">
            {pick(
              `Master Episode ${unlockInfo.prerequisiteNumber} first to unlock Episode ${episode.number}`,
              `أتقن الحلقة ${unlockInfo.prerequisiteNumber} أولاً لفتح الحلقة ${episode.number}`,
            )}
          </h1>
          <p className="text-sm muted">
            {pick(
              "Pass 75%+ on the 4-way comprehension gate of the previous episode to progress sequentially.",
              "حقق 75%+ في اختبار الفهم الرباعي للحلقة السابقة للانتقال بالتسلسل.",
            )}
          </p>
          <div className="flex justify-center gap-3 flex-wrap pt-2">
            <Link href={`/app/podcast/${unlockInfo.prerequisiteEpisodeId}`} className="btn btn-primary">
              ▶ {pick(`Go to Episode ${unlockInfo.prerequisiteNumber}`, `ابدأ الحلقة ${unlockInfo.prerequisiteNumber}`)}
            </Link>
            <Link href="/app/podcast" className="btn btn-ghost">
              ← {pick("Podcast Studio", "استوديو البودكاست")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentDrill = episode.pimsleurDrills[drillIdx] ?? episode.pimsleurDrills[0];

  return (
    <div className="space-y-5 pop">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/app/podcast" className="btn btn-ghost btn-sm min-h-[44px]">
          ← {pick("All Podcast Episodes", "كل حلقات البودكاست")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {([0.78, 0.92, 1.05] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setRate(s)}
              className={`btn btn-sm min-h-[44px] ${rate === s ? "btn-primary" : "btn-outline"}`}
            >
              {s === 0.78 ? "0.75x" : s === 0.92 ? "0.9x" : "1.0x"}
            </button>
          ))}
        </div>
      </div>

      <Tilt3D intensity={4}>
        <div className="card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip">{episode.cefr}</span>
              <span className="chip">⏱ {episode.durationMinutes} min</span>
              <span className="chip">+{episode.xpReward} XP</span>
            </div>
            <span className="chip !bg-sky-500/15 !text-sky-600 dark:!text-sky-300 flex items-center gap-2">
              <Equalizer3D active={playingAll || activeLine !== null} />
              🇦🇷 Buenos Aires Audio
            </span>
          </div>

        <div>
          <div className="text-xs font-bold text-[var(--brand)]" dir="ltr">
            {episode.titleEs}
          </div>
          <h1 className="text-2xl font-black mt-0.5">{pick(episode.titleEn, episode.titleAr)}</h1>
          <p className="text-sm muted mt-1">{pick(episode.summaryEn, episode.summaryAr)}</p>
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          {STAGES.map((st) => (
            <button
              key={st.key}
              type="button"
              onClick={() => setStage(st.key)}
              className={`btn btn-sm min-h-[44px] ${stage === st.key ? "btn-primary" : "btn-ghost"}`}
            >
              <span>{st.icon}</span>
              <span>{pick(st.en, st.ar)}</span>
            </button>
          ))}
        </div>
      </div>
      </Tilt3D>

      {stage === "transfer" && (
        <section className="card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-black">
              🧠 {pick("Stage 1: Language Transfer — Deduce First!", "المرحلة 1: استنتج القاعدة بنفسك (Language Transfer)")}
            </h2>
            <span className="chip">{pick("Pause & Think", "فكّر قبل الكشف")}</span>
          </div>

          <div className="space-y-4">
            {episode.transferPrompts.map((tp) => {
              const revealed = Boolean(revealedIds[tp.id]);
              return (
                <div key={tp.id} className="rounded-2xl border border-[var(--border)] p-4 space-y-3">
                  <p className="font-semibold text-sm sm:text-base">{pick(tp.questionEn, tp.questionAr)}</p>
                  <p className="text-xs muted">
                    💡 {pick("Hint:", "تلميح:")} {pick(tp.hintEn, tp.hintAr)}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setRevealedIds((r) => ({ ...r, [tp.id]: true }));
                        playLine(tp.revealEs);
                      }}
                      className="btn btn-primary btn-sm min-h-[44px]"
                    >
                      {revealed ? pick("🔊 Hear Insight Again", "🔊 أعد سماع القاعدة") : pick("Reveal & Hear Answer", "اكشف الإجابة واستمع للنطق")}
                    </button>
                  </div>
                  {revealed && (
                    <div className="rounded-xl soft p-3.5 space-y-1">
                      <div className="font-black text-base text-[var(--brand)]" dir="ltr">
                        {tp.revealEs}
                      </div>
                      <p className="text-xs sm:text-sm muted">{pick(tp.explanationEn, tp.explanationAr)}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={() => setStage("coffeebreak")} className="btn btn-accent min-h-[44px]">
              {pick("Next: Coffee Break Breakdown", "التالي: شرح Coffee Break")} →
            </button>
          </div>
        </section>
      )}

      {stage === "coffeebreak" && (
        <section className="card p-5 sm:p-6 space-y-4">
          <h2 className="text-lg font-black">
            ☕ {pick("Stage 2: Coffee Break Guided Breakdown", "المرحلة 2: التفكيك والتركيب ثنائي اللغة")}
          </h2>

          <div className="space-y-3">
            {episode.coffeeBreak.map((seg, i) => (
              <div key={i} className="rounded-2xl border border-[var(--border)] p-4 space-y-2.5">
                <p className="text-sm">{pick(seg.hostNoteEn, seg.hostNoteAr)}</p>
                <div className="rounded-xl soft p-3.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-black text-base" dir="ltr">
                      {seg.phraseEs}
                    </div>
                    <button
                      type="button"
                      onClick={() => playLine(seg.phraseEs)}
                      className="btn btn-primary btn-sm min-h-[44px]"
                    >
                      🔊 {pick("Listen AR", "استمع")}
                    </button>
                  </div>
                  <div className="text-xs font-semibold">{pick(seg.meaningEn, seg.meaningAr)}</div>
                  <div className="text-xs muted" dir="ltr">
                    <strong>{pick("Standard AVE:", "الفصحى:")}</strong> {seg.standardEs}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={() => setStage("transfer")} className="btn btn-ghost min-h-[44px]">
              ← {pick("Back", "رجوع")}
            </button>
            <button type="button" onClick={() => setStage("dialogue")} className="btn btn-accent min-h-[44px]">
              {pick("Next: Authentic BA Dialogue", "التالي: الحوار الأرجنتيني")} →
            </button>
          </div>
        </section>
      )}

      {stage === "dialogue" && (
        <section className="card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-black">
              🇦🇷 {pick("Stage 3: Notes in Spanish (Rioplatense Edition)", "المرحلة 3: الحوار الأرجنتيني الطبيعي")}
            </h2>
            <div className="flex flex-wrap gap-2">
              {playingAll ? (
                <button type="button" onClick={stopAudioNow} className="btn btn-outline btn-sm min-h-[44px]">
                  ⏹ {pick("Stop Dialogue", "إيقاف التشغيل")}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => playDialogueSequence(episode)}
                  className="btn btn-primary btn-sm min-h-[44px]"
                >
                  ▶ {pick("Play Full Dialogue", "تشغيل الحوار كاملاً")}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowTranslations((s) => !s)}
                className="btn btn-ghost btn-sm min-h-[44px]"
              >
                {showTranslations ? pick("Hide Translation (Ear Mode)", "إخفاء الترجمة (تدريب سمعي)") : pick("Show Translation", "إظهار الترجمة")}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            {episode.notesDialogue.map((line, i) => {
              const active = activeLine === i;
              return (
                <div
                  key={i}
                  className={`rounded-2xl border p-4 transition ${
                    active ? "border-[var(--brand)] bg-[var(--brand)]/10" : "border-[var(--border)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="chip">{line.speaker}</span>
                    <button
                      type="button"
                      onClick={() => playLine(line.es, i, speakerGender(line.speaker))}
                      className="btn btn-ghost btn-sm min-h-[44px]"
                    >
                      🔊 {pick("Play Line", "تشغيل")}
                    </button>
                  </div>
                  <div className="text-base sm:text-lg font-black mt-2" dir="ltr">
                    {line.es}
                  </div>
                  {showTranslations && <div className="text-xs sm:text-sm muted mt-1">{pick(line.en, line.ar)}</div>}
                  {line.slangNoteEn && (
                    <div className="text-xs mt-2 rounded-xl soft px-3 py-2 text-[var(--brand)]">
                      📌 {pick(line.slangNoteEn, line.slangNoteAr ?? line.slangNoteEn)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={() => setStage("coffeebreak")} className="btn btn-ghost min-h-[44px]">
              ← {pick("Back", "رجوع")}
            </button>
            <button type="button" onClick={() => setStage("pimsleur")} className="btn btn-accent min-h-[44px]">
              {pick("Next: Pimsleur Recall", "التالي: تمرين Pimsleur")} →
            </button>
          </div>
        </section>
      )}

      {stage === "pimsleur" && currentDrill && (
        <section className="card p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-black">
              🎙️ {pick("Stage 4: Pimsleur Pause-and-Speak Recall", "المرحلة 4: الاسترجاع التوقيتي (Pimsleur)")}
            </h2>
            <span className="chip">
              {drillIdx + 1} / {episode.pimsleurDrills.length}
            </span>
          </div>

          <div className="rounded-2xl soft p-5 space-y-4">
            <div className="font-bold text-base">{pick(currentDrill.cueEn, currentDrill.cueAr)}</div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => startPimsleurTimer(currentDrill.pauseSeconds)}
                className="btn btn-primary min-h-[44px]"
              >
                {countdown !== null
                  ? `⏳ ${pick("Speak now:", "تحدّث الآن:")} ${countdown}s`
                  : `⏱ ${pick(`Start ${currentDrill.pauseSeconds}s Recall Pause`, `ابدأ مؤقت ${currentDrill.pauseSeconds} ثوانٍ للنطق`)}`}
              </button>
              <button
                type="button"
                onClick={() => playLine(currentDrill.targetEs)}
                className="btn btn-ghost min-h-[44px]"
              >
                🔊 {pick("Hear Model", "اسمع النموذج")}
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold muted">{pick("Backward buildup chips (tap to hear):", "بناء الجملة خطوة بخطوة:")}</div>
              <div className="flex flex-wrap gap-2" dir="ltr">
                {currentDrill.breakdownEs.map((part) => (
                  <button
                    key={part}
                    type="button"
                    onClick={() => playLine(part)}
                    className="btn btn-outline btn-sm min-h-[44px]"
                  >
                    🔊 {part}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <input
                value={drillInput}
                onChange={(e) => setDrillInput(e.target.value)}
                placeholder={pick("Speak with mic or type from memory...", "انطق بالميكروفون أو اكتب من ذاكرتك...")}
                className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px]"
                dir="ltr"
              />
              <button
                type="button"
                onClick={() => triggerMic((t) => setDrillInput(t))}
                className={`btn min-h-[44px] ${listeningMic ? "btn-accent" : "btn-ghost"}`}
              >
                🎤 {listeningMic ? pick("Listening...", "جاري الاستماع...") : pick("Speak", "تحدّث")}
              </button>
              <button type="button" onClick={() => checkPimsleurAnswer(episode)} className="btn btn-primary min-h-[44px]">
                {pick("Verify Recall", "تحقق")}
              </button>
            </div>

            {drillVerified[currentDrill.id] && (
              <div className="rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-3 py-2 text-xs font-bold">
                ✓ {pick("Verified:", "تم التحقق:")} {currentDrill.targetEs}
              </div>
            )}
          </div>

          <div className="flex flex-wrap justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (timerRef.current !== null) { window.clearInterval(timerRef.current); timerRef.current = null; }
                setCountdown(null);
                if (drillIdx > 0) setDrillIdx((i) => i - 1);
                else setStage("dialogue");
              }}
              className="btn btn-ghost min-h-[44px]"
            >
              ← {pick("Back", "رجوع")}
            </button>
            {drillIdx < episode.pimsleurDrills.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  if (timerRef.current !== null) { window.clearInterval(timerRef.current); timerRef.current = null; }
                  setCountdown(null);
                  setDrillIdx((i) => i + 1);
                  setDrillInput("");
                }}
                className="btn btn-primary min-h-[44px]"
              >
                {pick("Next Prompt", "التمرين التالي")} →
              </button>
            ) : (
              <button type="button" onClick={() => setStage("verify")} className="btn btn-accent min-h-[44px]">
                {pick("Final Step: 4-Way Mastery Check", "الخطوة الأخيرة: اختبار الفهم الرباعي")} →
              </button>
            )}
          </div>
        </section>
      )}

      {stage === "verify" && (
        <section className="card p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-black">
                ✓ {pick("Stage 5: Multi-Method Comprehension Gate", "المرحلة 5: التحقق من الفهم بأربع طرق مختلفة")}
              </h2>
              <p className="text-xs muted">
                {pick(
                  "Pass 75%+ across logic deduction, pure listening, active recall, and cultural nuance to master this episode.",
                  "تجاوز 75% عبر الاستنتاج والسمع والاسترجاع النشط والفهم الثقافي لإتقان هذه الحلقة.",
                )}
              </p>
            </div>
            {submittedExam && (
              <span className={`chip ${submittedExam.passed ? "!bg-emerald-500/15 !text-emerald-600" : "!bg-rose-500/15 !text-rose-600"}`}>
                {submittedExam.score}% · {submittedExam.passed ? pick("Mastered", "متقَنة") : pick("Retry < 75%", "أعد المحاولة")}
              </span>
            )}
          </div>

          <div className="space-y-4">
            {episode.comprehensionChecks.map((q) => (
              <div key={q.id} className="rounded-2xl border border-[var(--border)] p-4 space-y-3">
                <div className="font-bold text-sm text-[var(--brand)]">{pick(q.titleEn, q.titleAr)}</div>
                {q.mode !== "produce" && q.audioEs && (
                  <button type="button" onClick={() => playLine(q.audioEs!)} className="btn btn-primary btn-sm min-h-[44px]">
                    🔊 {pick("Play Hidden Clip", "تشغيل المقطع السمعي")}
                  </button>
                )}
                <div className="font-semibold text-sm sm:text-base">{pick(q.promptEn, q.promptAr)}</div>

                {q.mode === "produce" ? (
                  <div className="space-y-2">
                    <div className="text-xs muted" dir="ltr">
                      {pick("Hint:", "تلميح:")} {q.hintEs}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        value={produceInputs[q.id] ?? ""}
                        onChange={(e) => setProduceInputs((p) => ({ ...p, [q.id]: e.target.value }))}
                        placeholder={pick("Speak or type exact Spanish phrase...", "انطق أو اكتب العبارة الإسبانية...")}
                        className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px]"
                        dir="ltr"
                      />
                      <button
                        type="button"
                        onClick={() => triggerMic((t) => setProduceInputs((p) => ({ ...p, [q.id]: t })))}
                        className="btn btn-ghost min-h-[44px]"
                      >
                        🎤 {pick("Mic", "مايك")}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid gap-2">
                    {q.options.map((opt, idx) => {
                      const picked = mcqAnswers[q.id] === idx;
                      const showResult = Boolean(submittedExam);
                      const isCorrect = idx === q.correctIndex;
                      const style = showResult
                        ? isCorrect
                          ? "border-emerald-500 bg-emerald-500/15"
                          : picked
                            ? "border-rose-500 bg-rose-500/15"
                            : "border-[var(--border)]"
                        : picked
                          ? "border-[var(--brand)] bg-[var(--brand)]/10"
                          : "border-[var(--border)] hover:border-[var(--brand)]/50";
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setMcqAnswers((a) => ({ ...a, [q.id]: idx }))}
                          className={`rounded-xl border p-3 text-start text-sm font-medium min-h-[44px] ${style}`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                )}

                {submittedExam && (
                  <div className="text-xs muted pt-1">
                    💬 {pick(q.feedbackEn, q.feedbackAr)}
                    {q.mode === "produce" ? ` (${q.targetEs})` : ""}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button type="button" onClick={() => setStage("pimsleur")} className="btn btn-ghost min-h-[44px]">
              ← {pick("Back to Recall", "العودة للتمرين الصوتي")}
            </button>
            <button
              type="button"
              onClick={() => void submitMasteryGate(episode)}
              className="btn btn-primary min-h-[44px]"
            >
              ✓ {pick("Grade & Save Episode Mastery", "تقييم وحفظ إتقان الحلقة")}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
