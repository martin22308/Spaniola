"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shell } from "@/components/Shell";
import { useApp } from "@/components/Providers";
import { conversations } from "@/lib/conversations";
import { PODCAST_EPISODES } from "@/lib/podcast";
import { speakText, unlockSpeech } from "@/lib/speech";
import { BookOpen, Headphones, Mic, RefreshCw, Volume2, WifiOff } from "lucide-react";

export default function OfflineWorkspacePage() {
  const router = useRouter();
  const { user, online, pick, character } = useApp();
  const [tab, setTab] = useState<"speak" | "podcast">("speak");
  const [hasCachedApp, setHasCachedApp] = useState(false);

  useEffect(() => {
    if (!user) {
      router.replace("/login");
    }
  }, [user, router]);

  useEffect(() => {
    if (typeof window !== "undefined" && "caches" in window) {
      window.caches.match("/app").then((m) => {
        if (m) setHasCachedApp(true);
      }).catch(() => undefined);
    }
  }, []);

  if (!user) return null;

  const speak = (text: string) => {
    unlockSpeech();
    speakText(text, { lang: "es-AR", rate: 0.92, gender: character ?? undefined });
  };

  return (
    <Shell>
      <div className="space-y-6 pop">
        <div className="card p-5 sm:p-6 bg-amber-500/8 border-amber-500/30 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="grid place-items-center w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 shrink-0">
              <WifiOff size={20} />
            </span>
            <div>
              <h1 className="font-black text-lg">
                {pick(`Offline mode · Welcome, ${user.name}`, `وضع الأوفلاين · أهلاً ${user.name}`)}
              </h1>
              <p className="text-xs muted mt-1 leading-relaxed">
                {online
                  ? pick(
                      "You're back online! Open the full synced dashboard anytime.",
                      "رجع الاتصال بالإنترنت! تقدر تفتح لوحة التحكم الكاملة دلوقتي.",
                    )
                  : pick(
                      "Signed in offline. Practise speaking, listen to pronunciation, and review podcasts without internet.",
                      "تم تسجيل الدخول بدون إنترنت. تدرّب على المحادثة والنطق والبودكاست أوفلاين.",
                    )}
              </p>
            </div>
          </div>
          {(online || hasCachedApp) && (
            <Link href="/app" className="btn btn-primary btn-sm">
              <RefreshCw size={14} /> {pick("Open full dashboard", "افتح اللوحة الكاملة")}
            </Link>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("speak")}
            className={`btn btn-sm ${tab === "speak" ? "btn-primary" : "btn-ghost"}`}
          >
            <Mic size={15} /> {pick("Offline Speaking", "محادثات أوفلاين")}
          </button>
          <button
            type="button"
            onClick={() => setTab("podcast")}
            className={`btn btn-sm ${tab === "podcast" ? "btn-primary" : "btn-ghost"}`}
          >
            <Headphones size={15} /> {pick("Offline Podcasts", "البودكاست أوفلاين")}
          </button>
          {hasCachedApp && (
            <Link href="/app/learn" className="btn btn-ghost btn-sm">
              <BookOpen size={15} /> {pick("Saved Lessons", "الدروس المحفوظة")}
            </Link>
          )}
        </div>

        {tab === "speak" && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {conversations.slice(0, 12).map((c) => {
              const firstTutor = c.turns.find((t) => t.role === "tutor");
              const sample = firstTutor && firstTutor.role === "tutor" ? firstTutor.es : "";
              return (
                <div key={c.id} className="card p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-2xl">{c.icon}</span>
                      <span className="chip">{c.level}</span>
                    </div>
                    <h2 className="font-black text-base mt-3">{pick(c.situationEn, c.situationAr)}</h2>
                    {sample && (
                      <p className="text-xs muted mt-2 leading-relaxed" dir="ltr">
                        {sample}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    {sample && (
                      <button
                        type="button"
                        onClick={() => speak(sample)}
                        className="btn btn-primary btn-sm flex-1"
                      >
                        <Volume2 size={14} /> {pick("Listen", "استمع")}
                      </button>
                    )}
                    {hasCachedApp && (
                      <Link href={`/app/speak/${c.id}`} className="btn btn-ghost btn-sm">
                        {pick("Open", "فتح")}
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === "podcast" && (
          <div className="grid sm:grid-cols-2 gap-4">
            {PODCAST_EPISODES.map((ep) => {
              const line = ep.notesDialogue[0]?.es ?? ep.summaryEn;
              return (
                <div key={ep.id} className="card p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="chip">{ep.cefr}</span>
                      <span className="text-xs muted">{ep.durationMinutes} {pick("min", "د")}</span>
                    </div>
                    <h2 className="font-black text-base mt-3">{pick(ep.titleEn, ep.titleAr)}</h2>
                    <p className="text-xs muted mt-1.5 leading-relaxed">{pick(ep.summaryEn, ep.summaryAr)}</p>
                  </div>
                  <div className="flex items-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => speak(line)}
                      className="btn btn-primary btn-sm flex-1"
                    >
                      <Volume2 size={14} /> {pick("Play intro", "تشغيل المقدمة")}
                    </button>
                    {hasCachedApp && (
                      <Link href={`/app/podcast/${ep.id}`} className="btn btn-ghost btn-sm">
                        {pick("Open", "فتح")}
                      </Link>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Shell>
  );
}
