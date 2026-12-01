"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/Providers";
import { Equalizer3D, Tilt3D } from "@/components/Tilt3D";
import { loadGamificationState, type GamificationState } from "@/lib/gamification";
import { PODCAST_EPISODES } from "@/lib/podcast";
import { getPodcastUnlockState } from "@/lib/progression";
import { getSpanishVoiceStatus, unlockSpeech, type VoiceStatus } from "@/lib/speech";

const METHOD_PILLARS = [
  {
    icon: "🧠",
    name: "Language Transfer",
    en: "Think & deduce grammar from English/Arabic roots before seeing answers",
    ar: "استنتج القواعد من الروابط اللغوية قبل رؤية الإجابة",
  },
  {
    icon: "☕",
    name: "Coffee Break Spanish",
    en: "Guided bilingual breakdown comparing Standard AVE vs. Argentina",
    ar: "شرح ثنائي اللغة يقارن الفصحى باللهجة الأرجنتينية",
  },
  {
    icon: "🇦🇷",
    name: "Notes in Spanish",
    en: "Natural Porteño dialogues with speed control & cultural notes",
    ar: "حوارات أرجنتينية طبيعية مع تحكم بالسرعة وملاحظات ثقافية",
  },
  {
    icon: "🎙️",
    name: "Pimsleur + 4-Way Check",
    en: "Timed pause-to-speak drills + 4 distinct comprehension gates",
    ar: "مؤقت صمت للاسترجاع الصوتي + 4 اختبارات متنوعة للتأكد من الفهم",
  },
];

export function PodcastHub() {
  const { pick, character } = useApp();
  const [filter, setFilter] = useState<"all" | "A1-A2" | "B1" | "B2" | "C1-C2">("all");
  const [gamification, setGamification] = useState<GamificationState | null>(null);
  const [voice, setVoice] = useState<VoiceStatus>({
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
    void loadGamificationState().then(setGamification);
    const refresh = () => setVoice(getSpanishVoiceStatus(true, character ?? undefined));
    refresh();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = refresh;
    }
  }, [character]);

  const mastered = useMemo(() => new Set(gamification?.masteredPodcasts ?? []), [gamification]);
  const scores = gamification?.podcastScores ?? {};

  const filtered = useMemo(() => {
    if (filter === "all") return PODCAST_EPISODES;
    if (filter === "A1-A2") return PODCAST_EPISODES.filter((e) => e.cefr === "A1" || e.cefr === "A2");
    if (filter === "B1") return PODCAST_EPISODES.filter((e) => e.cefr === "B1");
    if (filter === "B2") return PODCAST_EPISODES.filter((e) => e.cefr === "B2");
    return PODCAST_EPISODES.filter((e) => e.cefr === "C1" || e.cefr === "C2");
  }, [filter]);

  const masteryPct = Math.round((mastered.size / PODCAST_EPISODES.length) * 100);

  return (
    <div className="space-y-6 pop">
      <Tilt3D intensity={5}>
        <div className="card p-6 bg-gradient-to-br from-indigo-500/14 via-[var(--surface)] to-amber-500/12 border-[var(--brand)]/25 overflow-hidden">
          <div aria-hidden className="orbit-glow absolute -top-10 -end-10 w-56 h-56 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="chip !bg-emerald-500/15 !text-emerald-600">
                ✓ {pick("100% Offline Audio Engine", "يعمل 100% أوفلاين")}
              </span>
              <span className="chip">
                {voice.hasRioplatense
                  ? `🇦🇷 ${pick("es-AR Voice Active", "صوت es-AR الأرجنتيني مفعّل")}`
                  : voice.supported
                    ? `🔊 ${voice.activeLang ?? "es"} ${pick("Device TTS Fallback", "صوت الجهاز الاحتياطي")}`
                    : pick("Text + Visual Timers Ready", "النصوص والمؤقتات جاهزة")}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black flex flex-wrap items-center gap-2.5">
              <span>🎙️ {pick("Interactive Rioplatense Podcast Studio", "استوديو البودكاست الأرجنتيني التفاعلي")}</span>
              <span className="text-[var(--brand)]"><Equalizer3D active /></span>
            </h1>
            <p className="text-sm muted">
              {pick(
                "One offline-first learning show uniting Language Transfer thinking, Coffee Break structure, Notes in Spanish Porteño conversations, and Pimsleur active recall checks.",
                "بودكاست تعليمي تفاعلي يعمل بدون إنترنت ويدمج أسلوب Language Transfer و Coffee Break و Notes in Spanish و Pimsleur للتأكد من فهمك الفعلي بأكثر من طريقة.",
              )}
            </p>
          </div>

          <div className="card p-4 w-full sm:w-auto sm:min-w-[210px] space-y-2 bg-[var(--surface)]">
            <div className="flex items-center justify-between text-xs font-bold">
              <span>{pick("Podcast Mastery", "إتقان الحلقات")}</span>
              <span>
                {mastered.size} / {PODCAST_EPISODES.length}
              </span>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${masteryPct}%` }} />
            </div>
            <div className="text-xs muted">
              {pick("Earn +80 to +150 XP per mastered episode", "اكسب 80 إلى 150 نقطة خبرة لكل حلقة تتقنها")}
            </div>
          </div>
        </div>

        <div className="mt-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {METHOD_PILLARS.map((m) => (
            <div key={m.name} className="rounded-2xl soft p-3.5 space-y-1">
              <div className="font-bold text-sm flex items-center gap-1.5">
                <span>{m.icon}</span>
                <span>{m.name}</span>
              </div>
              <p className="text-xs muted">{pick(m.en, m.ar)}</p>
            </div>
          ))}
        </div>
      </div>
      </Tilt3D>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {(["all", "A1-A2", "B1", "B2", "C1-C2"] as const).map((band) => (
            <button
              key={band}
              type="button"
              onClick={() => setFilter(band)}
              className={`btn btn-sm min-h-[44px] ${filter === band ? "btn-primary" : "btn-ghost"}`}
            >
              {band === "all" ? pick("All Levels (8)", "كل المستويات (8)") : band}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => unlockSpeech()}
          className="btn btn-outline btn-sm min-h-[44px]"
        >
          🔊 {pick("Test / Unlock Mobile Audio", "تفعيل صوت الهاتف (iOS / Android)")}
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-4">
        {filtered.map((ep) => {
          const isMastered = mastered.has(ep.id);
          const bestScore = scores[ep.id];
          const unlock = getPodcastUnlockState(ep.id, [...mastered]);
          if (!unlock.unlocked) {
            return (
              <div
                key={ep.id}
                className="card p-5 flex flex-col justify-between gap-4 opacity-70"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="chip">{ep.cefr}</span>
                      <span className="chip">⏱ {ep.durationMinutes} min</span>
                    </div>
                    <span className="chip !bg-amber-500/15 !text-amber-700 dark:!text-amber-300">
                      🔒 {pick(`Complete Ep. ${unlock.prerequisiteNumber} first`, `أتقن الحلقة ${unlock.prerequisiteNumber} أولاً`)}
                    </span>
                  </div>
                  <div>
                    <div className="text-xs font-bold muted" dir="ltr">
                      {ep.titleEs}
                    </div>
                    <h2 className="text-lg font-black mt-0.5">{pick(ep.titleEn, ep.titleAr)}</h2>
                  </div>
                  <p className="text-xs sm:text-sm muted">{pick(ep.summaryEn, ep.summaryAr)}</p>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--border)] text-xs font-bold muted">
                  <span>🔒 {pick("Prerequisite Required", "يتطلب إتقان الحلقة السابقة")}</span>
                  <Link href={`/app/podcast/${unlock.prerequisiteEpisodeId}`} className="text-[var(--brand)] hover:underline">
                    {pick(`Go to Ep. ${unlock.prerequisiteNumber}`, `اذهب للحلقة ${unlock.prerequisiteNumber}`)} →
                  </Link>
                </div>
              </div>
            );
          }
          return (
            <Link
              key={ep.id}
              href={`/app/podcast/${ep.id}`}
              onClick={() => unlockSpeech()}
              className="lesson-card card p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="chip">{ep.cefr}</span>
                    <span className="chip">⏱ {ep.durationMinutes} min</span>
                    <span className="chip">+{ep.xpReward} XP</span>
                  </div>
                  {isMastered ? (
                    <span className="chip !bg-emerald-500/15 !text-emerald-600">
                      ✓ {pick("Mastered", "متقَنة")} {typeof bestScore === "number" ? `(${bestScore}%)` : ""}
                    </span>
                  ) : typeof bestScore === "number" ? (
                    <span className="chip">{pick("Best:", "أفضل درجة:")} {bestScore}%</span>
                  ) : null}
                </div>

                <div>
                  <div className="text-xs font-bold text-[var(--brand)]" dir="ltr">
                    {ep.titleEs}
                  </div>
                  <h2 className="text-lg font-black mt-0.5">{pick(ep.titleEn, ep.titleAr)}</h2>
                </div>
                <p className="text-xs sm:text-sm muted">{pick(ep.summaryEn, ep.summaryAr)}</p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border)] text-xs font-bold text-[var(--brand)]">
                <span>
                  {pick("4 Interactive Stages + 4 Checks", "4 مراحل تفاعلية + 4 اختبارات فهم")}
                </span>
                <span>{pick("Listen & Practice", "ابدأ الحلقة")} →</span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
