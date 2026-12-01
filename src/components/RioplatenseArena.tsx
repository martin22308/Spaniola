"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/Providers";
import { Tilt3D } from "@/components/Tilt3D";
import {
  loadGamificationState,
  recordRioplatenseQuestCompletion,
  type GamificationState,
} from "@/lib/gamification";
import {
  computeRioplatensePhaseUnlocks,
  maxUnlockedRioplatenseDay,
} from "@/lib/progression";
import {
  comboMultiplier,
  computeEarnedBadges,
  getRioplatenseDay,
  rankForXp,
  RIOPLATENSE_BADGES,
  RIOPLATENSE_PHASES,
} from "@/lib/rioplatense";
import { getSpanishVoiceStatus, speakText, unlockSpeech, type VoiceStatus } from "@/lib/speech";

export function RioplatenseArena() {
  const { pick, toast } = useApp();
  const [selectedDay, setSelectedDay] = useState(1);
  const [state, setState] = useState<GamificationState | null>(null);
  const [pickedOption, setPickedOption] = useState<number | null>(null);
  const [typedAnswer, setTypedAnswer] = useState("");
  const [showStandard, setShowStandard] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>({
    supported: false,
    hasRioplatense: false,
    hasNaturalVoice: false,
    activeLang: null,
    voiceName: null,
    characterGender: "girl",
    orpheusConfigured: false,
    elevenLabsConfigured: false,
    orpheusProvider: "none",
  });

  useEffect(() => {
    void loadGamificationState().then((loaded) => {
      setState(loaded);
      try {
        const cachedPlan = window.localStorage.getItem("lingua:plan:v1");
        if (cachedPlan) {
          const parsed = JSON.parse(cachedPlan) as { currentDay?: number; summary?: { currentDay?: number } };
          const day = parsed.currentDay ?? parsed.summary?.currentDay ?? 1;
          if (typeof day === "number" && day >= 1 && day <= 150) setSelectedDay(day);
        }
      } catch {
        // Ignore missing cached plan day
      }
    });
    const refreshVoices = () => setVoiceStatus(getSpanishVoiceStatus(true));
    void Promise.resolve().then(refreshVoices);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = refreshVoices;
    }
  }, []);

  const quest = useMemo(() => getRioplatenseDay(selectedDay), [selectedDay]);
  const completedQuests = useMemo(() => state?.completedQuests ?? [], [state?.completedQuests]);
  const masteredPodcasts = useMemo(() => state?.masteredPodcasts ?? [], [state?.masteredPodcasts]);
  const planXp = state?.planXp ?? 0;
  const combo = state?.combo ?? 0;
  const rank = useMemo(() => rankForXp(planXp), [planXp]);
  const badges = useMemo(
    () =>
      computeEarnedBadges({
        completedQuests,
        masteredPodcasts,
        combo,
        planXp,
        maxDayReached: selectedDay,
      }),
    [completedQuests, masteredPodcasts, combo, planXp, selectedDay],
  );
  const unlockedSet = useMemo(() => new Set(badges.map((b) => b.code)), [badges]);
  const phaseUnlocks = useMemo(() => computeRioplatensePhaseUnlocks(completedQuests), [completedQuests]);
  const maxAllowedDay = useMemo(() => maxUnlockedRioplatenseDay(completedQuests), [completedQuests]);
  const isTodayCompleted = completedQuests.includes(quest.day);
  const mult = comboMultiplier(combo);

  function playPhrase() {
    unlockSpeech();
    speakText(quest.drill.phraseArEs, { lang: "es-AR", rate: 0.9, preferRioplatense: true });
  }

  async function submitQuestCheck(optionIndex?: number) {
    unlockSpeech();
    const normalize = (s: string) =>
      s
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[¿¡!?.,]/g, "")
        .trim();

    let passed = false;
    if (typeof optionIndex === "number") {
      setPickedOption(optionIndex);
      passed = optionIndex === quest.drill.correctIndex;
    } else {
      const clean = normalize(typedAnswer);
      passed = clean.length >= 2 && quest.drill.acceptedTyping.some((a) => clean.includes(normalize(a)));
    }

    if (!passed) {
      toast(
        pick(
          "Not quite Porteño yet — listen once more and check the culture tip!",
          "ليست الأرجنتينية الدقيقة بعد — استمع للنطق وراجع الملاحظة!",
        ),
        "error",
      );
      return;
    }

    const res = await recordRioplatenseQuestCompletion({
      day: quest.day,
      baseXp: quest.baseXp,
      maxDayReached: selectedDay,
    });
    setState(res.state);
    toast(
      pick(
        `¡De diez! +${res.gainedXp} Rioplatense XP`,
        `ممتاز (De diez)! +${res.gainedXp} نقطة خبرة أرجنتينية`,
      ),
    );
    for (const b of res.newlyUnlocked) {
      toast(`${b.icon} ${pick("Unlocked badge:", "شارة جديدة:")} ${pick(b.titleEn, b.titleAr)}`);
    }
  }

  return (
    <section className="space-y-5 pop">
      <Tilt3D intensity={5}>
        <div className="card p-5 sm:p-6 bg-gradient-to-br from-sky-500/12 via-[var(--surface)] to-indigo-500/12 border-sky-500/25">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip !bg-sky-500/15 !text-sky-700 dark:!text-sky-300">
                🇦🇷 {pick("Rioplatense Gamified Track", "مسار الأرجنتين التفاعلي باللعب")}
              </span>
              <span className="chip">{quest.phase.cefrBand}</span>
              <span className="chip">
                🔥 {combo} {pick("Combo", "سلسلة")} ({mult}x)
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black mt-1">
              {rank.current.icon} {pick(rank.current.titleEn, rank.current.titleAr)} ·{" "}
              <span className="text-[var(--brand)]">{planXp} XP</span>
            </h2>
            <p className="text-xs sm:text-sm muted max-w-2xl">
              {pick(
                "Structured 150-day immersion combining AVE Global mastery with real Buenos Aires voseo, sheísmo (/ʃ/), lunfardo, and daily interactive speaking verification. Fluency depends on daily speaking consistency.",
                "منهج 150 يومًا احترافي يدمج أساسيات معهد ثربانتس AVE مع لهجة الأرجنتين الحقيقية (voseo، نطق الشين /ʃ/، اللونفاردو، والتمرين التفاعلي اليومي). التحسن الفعلي يعتمد على التزامك اليومي بالنطق والاستماع.",
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedDay((d) => Math.max(1, d - 1));
                setPickedOption(null);
                setTypedAnswer("");
              }}
              className="btn btn-ghost btn-sm min-h-[44px]"
              aria-label={pick("Previous day", "اليوم السابق")}
            >
              ←
            </button>
            <div className="px-3 py-2 rounded-2xl soft text-center min-w-[82px] sm:min-w-[92px]">
              <div className="text-[11px] muted font-bold">{pick("Quest Day", "يوم المهمة")}</div>
              <div className="font-black text-base">{selectedDay} / 150</div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (selectedDay + 1 > maxAllowedDay) {
                  toast(
                    pick(
                      `Finish ${quest.phase.titleEn} drills first to unlock the next phase!`,
                      `أكمل تمارين مرحلة ${quest.phase.titleAr} أولاً لفتح المرحلة التالية!`,
                    ),
                    "error",
                  );
                  return;
                }
                setSelectedDay((d) => Math.min(maxAllowedDay, d + 1));
                setPickedOption(null);
                setTypedAnswer("");
              }}
              className={`btn btn-ghost btn-sm min-h-[44px] ${selectedDay >= maxAllowedDay ? "opacity-50" : ""}`}
              aria-label={pick("Next day", "اليوم التالي")}
            >
              →
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-1.5">
          <div className="flex justify-between text-xs font-semibold">
            <span>
              {rank.next
                ? pick(`Next rank: ${rank.next.icon} ${rank.next.titleEn} (${rank.next.minXp} XP)`, `الرتبة التالية: ${rank.next.icon} ${rank.next.titleAr} (${rank.next.minXp} XP)`)
                : pick("Maximum Rioplatense Rank Reached!", "وصلت لأعلى رتبة ريوبلاتينسية!")}
            </span>
            <span>{rank.pct}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${rank.pct}%` }} />
          </div>
        </div>

        <div className="mt-4 grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {RIOPLATENSE_PHASES.map((phase) => {
            const active = phase.id === quest.phase.id;
            const unlock = phaseUnlocks[phase.id];
            return (
              <button
                key={phase.id}
                type="button"
                onClick={() => {
                  if (!unlock.unlocked) {
                    toast(
                      pick(
                        `Locked: Complete ${unlock.prerequisitePhase} drills first!`,
                        `مقفل: أكمل تمارين مرحلة ${unlock.prerequisitePhase} أولاً!`,
                      ),
                      "error",
                    );
                    return;
                  }
                  setSelectedDay(phase.fromDay);
                  setPickedOption(null);
                }}
                className={`lesson-card text-start rounded-2xl border p-3 transition min-h-[44px] ${
                  active
                    ? "border-[var(--brand)] bg-[var(--brand)]/10 shadow-[0_4px_0_var(--depth-line)]"
                    : unlock.unlocked
                      ? "border-[var(--border)] bg-[var(--surface)]/70 hover:border-[var(--brand)]/50"
                      : "border-[var(--border)] bg-[var(--surface)]/40 opacity-65"
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span style={{ color: phase.accentColor }}>
                    {pick(`Days ${phase.fromDay}–${phase.toDay}`, `الأيام ${phase.fromDay}–${phase.toDay}`)}
                  </span>
                  <span className="chip !py-0.5 !px-2">
                    {unlock.unlocked ? `${unlock.doneCount}/${unlock.requiredCount}` : `🔒 ${phase.cefrBand}`}
                  </span>
                </div>
                <div className="font-bold text-sm mt-1">{pick(phase.titleEn, phase.titleAr)}</div>
                <p className="text-[11px] muted mt-1 line-clamp-2">{pick(phase.goalEn, phase.goalAr)}</p>
              </button>
            );
          })}
        </div>
      </div>
      </Tilt3D>

      <div className="grid lg:grid-cols-[1.2fr_.8fr] gap-4">
        <div className="card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="chip">{quest.drill.tagEs}</span>
              <h3 className="text-lg font-black mt-1">
                {pick("Today's Argentine Quest", "المهمة الأرجنتينية اليومية")}: {pick(quest.drill.focusEn, quest.drill.focusAr)}
              </h3>
            </div>
            <span className={`chip ${isTodayCompleted ? "!bg-emerald-500/15 !text-emerald-600" : ""}`}>
              {isTodayCompleted ? pick("✓ Completed", "✓ مكتملة") : `+${Math.round(quest.baseXp * mult)} XP`}
            </span>
          </div>

          <div className="rounded-2xl soft p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-lg sm:text-xl font-black" dir="ltr">
                {quest.drill.phraseArEs}
              </div>
              <button type="button" onClick={playPhrase} className="btn btn-primary btn-sm min-h-[44px]">
                🔊 {pick("Hear Argentina", "اسمع النطق الأرجنتيني")}
              </button>
            </div>
            <div className="text-xs font-mono muted" dir="ltr">
              {quest.drill.phoneticsHint}
              {voiceStatus.supported && !voiceStatus.hasRioplatense
                ? ` · ${pick("Using device es-* fallback voice", "يستخدم صوت الإسبانية المتاح على الجهاز")}`
                : ""}
            </div>
            <div className="text-sm font-semibold">{pick(quest.drill.meaningEn, quest.drill.meaningAr)}</div>

            <div className="pt-1 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowStandard((s) => !s)}
                className="text-xs font-bold text-[var(--brand)] underline"
              >
                {showStandard
                  ? pick("Hide Spain/Standard contrast", "إخفاء المقارنة بالفصحى")
                  : pick("Compare vs. Spain/Standard AVE", "قارن مع الإسبانية القياسية AVE")}
              </button>
            </div>
            {showStandard && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs space-y-1">
                <div dir="ltr">
                  <strong>{pick("Standard AVE:", "الفصحى:")}</strong> {quest.drill.standardEs}
                </div>
                <div className="muted">{pick(quest.drill.cultureNoteEn, quest.drill.cultureNoteAr)}</div>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="font-bold text-sm">
              🎯 {pick("Verify you got it:", "تأكد من فهمك الآن:")} {pick(quest.drill.promptQuestionEn, quest.drill.promptQuestionAr)}
            </div>
            <div className="grid sm:grid-cols-3 gap-2">
              {quest.drill.options.map((opt, idx) => {
                const chosen = pickedOption === idx;
                const correct = idx === quest.drill.correctIndex;
                const style = chosen
                  ? correct
                    ? "border-emerald-500 bg-emerald-500/15"
                    : "border-rose-500 bg-rose-500/15"
                  : "border-[var(--border)] hover:border-[var(--brand)]";
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => void submitQuestCheck(idx)}
                    className={`rounded-2xl border p-3 text-start text-sm font-semibold transition min-h-[44px] ${style}`}
                    dir="ltr"
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                placeholder={pick("Or type the Argentine phrase from memory...", "أو اكتب العبارة الأرجنتينية من ذاكرتك...")}
                className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px]"
                dir="ltr"
              />
              <button type="button" onClick={() => void submitQuestCheck()} className="btn btn-outline min-h-[44px]">
                {pick("Check Answer", "تحقق من الإجابة")}
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-5 space-y-3 bg-gradient-to-br from-amber-500/10 to-orange-500/5 border-amber-500/25">
            <div className="flex items-center justify-between">
              <span className="chip">🎙️ {pick("Offline Interactive Podcast", "البودكاست التفاعلي أوفلاين")}</span>
              <span className="text-xs font-bold muted">
                {masteredPodcasts.length} / 8 {pick("mastered", "متقَنة")}
              </span>
            </div>
            <h3 className="font-black text-base">
              {pick("Today's Audio Immersion Episode", "حلقة الاستماع والتفكير اليومية")}
            </h3>
            <p className="text-xs muted">
              {pick(
                "Combines Language Transfer pattern deduction, Coffee Break explanations, Notes in Spanish Porteño dialogues, and Pimsleur spoken recall — 100% offline.",
                "يدمج أسلوب Language Transfer في استنتاج القواعد، وشرح Coffee Break، وحوارات Notes in Spanish الأرجنتينية، وتكرار Pimsleur الصوتي — أوفلاين بالكامل.",
              )}
            </p>
            <Link href={`/app/podcast/${quest.podcastEpisodeId}`} className="btn btn-accent w-full min-h-[44px]">
              ▶ {pick("Open Today's Episode", "افتح حلقة اليوم التفاعلية")}
            </Link>
            <Link href="/app/podcast" className="btn btn-ghost btn-sm w-full min-h-[44px]">
              {pick("Browse All 8 Podcast Episodes", "استعرض كل حلقات البودكاست")}
            </Link>
          </div>

          <div className="card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-black text-sm">{pick("Rioplatense Badges", "شارات بوينس آيرس")}</h3>
              <span className="text-xs muted">
                {badges.length} / {RIOPLATENSE_BADGES.length}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {RIOPLATENSE_BADGES.map((b) => {
                const earned = unlockedSet.has(b.code);
                return (
                  <div
                    key={b.code}
                    className={`rounded-xl border p-2.5 text-xs ${
                      earned ? "border-emerald-500/40 bg-emerald-500/10" : "border-[var(--border)] opacity-60"
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <span>{b.icon}</span>
                      <span className="truncate">{pick(b.titleEn, b.titleAr)}</span>
                    </div>
                    <div className="text-[10px] muted mt-0.5 line-clamp-2">{pick(b.conditionEn, b.conditionAr)}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
