"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Shell } from "@/components/Shell";
import { PlanView } from "@/components/PlanView";
import { CharacterSelector } from "@/components/CharacterSelector";
import { useApp } from "@/components/Providers";
import { conversations } from "@/lib/conversations";
import { allLessons, dailyWord } from "@/lib/curriculum";
import { PODCAST_EPISODES } from "@/lib/podcast";
import { offline } from "@/lib/offline";
import { getCachedAudioCount, precacheAudioClips, speakText, unlockSpeech } from "@/lib/speech";
import { BookOpen, CalendarRange, Compass, Headphones, Mic, RefreshCw, Sparkles, Volume2, WifiOff } from "lucide-react";

type SavedWord = { id: number | string; spanish: string; arabic: string; english: string; exampleEs?: string };

export function OfflineWorkspace() {
  const { user, online, pick, character, theme, toggleTheme, lang, setLang, setUser } = useApp();
  const [section, setSection] = useState<string>("/app");
  const [hasCachedApp, setHasCachedApp] = useState(false);
  const [levelFilter, setLevelFilter] = useState<string>("A1");
  const [activeLessonSlug, setActiveLessonSlug] = useState<string | null>(null);
  const [practiceIdx, setPracticeIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [savedWords, setSavedWords] = useState<SavedWord[]>([]);
  const [downloadedCount, setDownloadedCount] = useState(0);
  const [audioCount, setAudioCount] = useState(0);
  const [cachingAudio, setCachingAudio] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && "caches" in window) {
      window.caches
        .match("/app")
        .then((m) => {
          if (m) setHasCachedApp(true);
        })
        .catch(() => undefined);
    }
    offline.all<SavedWord>("vocabulary").then(setSavedWords).catch(() => undefined);
    offline.all("lessons").then((rows) => setDownloadedCount(rows.length)).catch(() => undefined);
    getCachedAudioCount().then(setAudioCount).catch(() => undefined);
  }, []);

  async function downloadOfflineAudioNow() {
    setCachingAudio(true);
    const queue: string[] = [dailyWord.es, dailyWord.phraseEs];
    for (const c of conversations.slice(0, 15)) {
      const t = c.turns.find((x) => x.role === "tutor");
      if (t && t.role === "tutor" && t.es) queue.push(t.es);
    }
    for (const ep of PODCAST_EPISODES) {
      if (ep.notesDialogue[0]?.es) queue.push(ep.notesDialogue[0].es);
    }
    for (const lesson of allLessons.slice(0, 18)) {
      for (const d of lesson.content.dialogue) queue.push(d.es);
      for (const v of lesson.content.vocabulary) queue.push(v.es);
    }
    await precacheAudioClips(queue.slice(0, 200), character ?? "girl");
    const count = await getCachedAudioCount();
    setAudioCount(count);
    setCachingAudio(false);
  }

  const practiceDeck = useMemo(() => {
    const items: { es: string; ar: string; en: string; ex?: string }[] = [];
    for (const l of allLessons.slice(0, 12)) {
      for (const v of l.content.vocabulary) {
        items.push({ es: v.es, ar: v.ar, en: v.en, ex: v.example });
      }
    }
    return items;
  }, []);

  if (!user) return null;

  const speak = (text: string) => {
    unlockSpeech();
    speakText(text, { lang: "es-AR", rate: 0.92, gender: character ?? undefined });
  };

  const activeLesson = activeLessonSlug ? allLessons.find((l) => l.slug === activeLessonSlug) ?? null : null;
  const filteredLessons = allLessons.filter((l) => levelFilter === "ALL" || l.levelId === levelFilter);
  const currentCard = practiceDeck[practiceIdx % Math.max(1, practiceDeck.length)];

  return (
    <Shell offlineActiveHref={section} onOfflineNavigate={(href) => { setSection(href); setActiveLessonSlug(null); }}>
      <div className="space-y-6 pop min-w-0">
        <div className="card p-4 sm:p-5 bg-amber-500/8 border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <span className="grid place-items-center w-10 h-10 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 shrink-0">
              <WifiOff size={20} />
            </span>
            <div className="min-w-0">
              <h1 className="font-black text-base sm:text-lg">
                {pick(`Offline mode · ${user.name}`, `وضع الأوفلاين · ${user.name}`)}
              </h1>
              <p className="text-xs muted mt-0.5 leading-relaxed">
                {online
                  ? pick("Back online! You can open the full synced dashboard anytime.", "رجع الإنترنت! تقدر تفتح اللوحة الكاملة دلوقتي.")
                  : pick("Navigate freely across all offline sections without internet.", "تقدر تتنقل بين كل أقسام التطبيق أوفلاين بدون إنترنت.")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="chip">🔊 {audioCount} {pick("offline audio", "صوت أوفلاين")}</span>
            {online && (
              <button type="button" onClick={() => void downloadOfflineAudioNow()} disabled={cachingAudio} className="btn btn-outline btn-sm">
                {cachingAudio ? "…" : pick("Cache audio", "تحميل الأصوات")}
              </button>
            )}
            {(online || hasCachedApp) && (
              <Link href="/app" className="btn btn-primary btn-sm shrink-0">
                <RefreshCw size={14} /> {pick("Full dashboard", "اللوحة الكاملة")}
              </Link>
            )}
          </div>
        </div>

        {section === "/app" && (
          <div className="space-y-5">
            <div className="grid sm:grid-cols-3 gap-4">
              <div className="card p-4 sm:p-5">
                <div className="text-xs muted font-bold">{pick("Downloaded lessons", "دروس محمّلة")}</div>
                <div className="text-2xl font-black mt-1">{downloadedCount || allLessons.length}</div>
              </div>
              <div className="card p-4 sm:p-5">
                <div className="text-xs muted font-bold">{pick("Saved words", "كلمات محفوظة")}</div>
                <div className="text-2xl font-black mt-1">{savedWords.length || practiceDeck.length}</div>
              </div>
              <div className="card p-4 sm:p-5">
                <div className="text-xs muted font-bold">{pick("Offline podcasts", "بودكاست أوفلاين")}</div>
                <div className="text-2xl font-black mt-1">{PODCAST_EPISODES.length}</div>
              </div>
            </div>

            <section className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-black text-lg">{pick("Word of the day", "كلمة اليوم")}</h2>
                <button type="button" onClick={() => speak(dailyWord.es)} className="btn btn-ghost btn-sm !px-2.5">🔊</button>
              </div>
              <div className="text-2xl font-black" dir="ltr">{dailyWord.es}</div>
              <div className="text-sm muted">{dailyWord.ar} · {dailyWord.en}</div>
              <div className="rounded-2xl soft p-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-bold" dir="ltr">{dailyWord.phraseEs}</div>
                  <div className="text-xs muted mt-0.5">{pick(dailyWord.phraseEn, dailyWord.phraseAr)}</div>
                </div>
                <button type="button" onClick={() => speak(dailyWord.phraseEs)} className="btn btn-primary btn-sm shrink-0">🔊</button>
              </div>
            </section>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { href: "/app/speak", icon: <Mic size={18} />, en: "Daily speaking", ar: "المحادثة اليومية" },
                { href: "/app/podcast", icon: <Headphones size={18} />, en: "Podcasts", ar: "البودكاست" },
                { href: "/app/learn", icon: <Compass size={18} />, en: "Lessons", ar: "مسار التعلّم" },
                { href: "/app/practice", icon: <Sparkles size={18} />, en: "Smart practice", ar: "الممارسة الذكية" },
                { href: "/app/plan", icon: <CalendarRange size={18} />, en: "150-day plan", ar: "خطة ١٥٠ يومًا" },
                { href: "/app/vocabulary", icon: <BookOpen size={18} />, en: "Vocabulary", ar: "المفردات" },
              ].map((item) => (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => setSection(item.href)}
                  className="card p-4 text-start hover:border-[var(--brand)] transition flex items-center gap-3"
                >
                  <span className="grid place-items-center w-9 h-9 rounded-xl soft shrink-0 text-[var(--brand)]">{item.icon}</span>
                  <span className="font-bold text-sm">{pick(item.en, item.ar)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {(section === "/app/speak" || section === "/app/conversation" || section === "/app/argentina") && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {conversations.slice(0, 15).map((c) => {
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
                    {sample && <p className="text-xs muted mt-2 leading-relaxed" dir="ltr">{sample}</p>}
                  </div>
                  {sample && (
                    <button type="button" onClick={() => speak(sample)} className="btn btn-primary btn-sm w-full">
                      <Volume2 size={14} /> {pick("Listen", "استمع")}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {section === "/app/podcast" && (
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
                  <button type="button" onClick={() => speak(line)} className="btn btn-primary btn-sm w-full">
                    <Volume2 size={14} /> {pick("Play intro", "تشغيل المقدمة")}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {section === "/app/learn" && (
          activeLesson ? (
            <div className="space-y-4">
              <button type="button" onClick={() => setActiveLessonSlug(null)} className="btn btn-ghost btn-sm">
                ← {pick("Back to lessons", "العودة للدروس")}
              </button>
              <div className="card p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <span className="chip">{activeLesson.levelId}</span>
                  <h2 className="font-black text-xl">{pick(activeLesson.titleEn, activeLesson.titleAr)}</h2>
                </div>
                <p className="text-sm muted">{pick(activeLesson.summaryEn, activeLesson.summaryAr)}</p>
                <div className="space-y-2">
                  <h3 className="font-bold text-sm">{pick("Dialogue", "الحوار")}</h3>
                  {activeLesson.content.dialogue.map((d, i) => (
                    <div key={i} className="rounded-xl soft p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--brand)]">{d.speaker}</div>
                        <div className="text-sm font-semibold" dir="ltr">{d.es}</div>
                        <div className="text-xs muted mt-0.5">{pick(d.en, d.ar)}</div>
                      </div>
                      <button type="button" onClick={() => speak(d.es)} className="btn btn-ghost btn-sm !px-2.5 shrink-0">🔊</button>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <h3 className="font-bold text-sm">{pick("Vocabulary", "المفردات")}</h3>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {activeLesson.content.vocabulary.map((v, i) => (
                      <div key={i} className="rounded-xl border border-[var(--border)] p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm" dir="ltr">{v.es}</div>
                          <div className="text-xs muted">{pick(v.en, v.ar)}</div>
                        </div>
                        <button type="button" onClick={() => speak(v.es)} className="btn btn-ghost btn-sm !px-2 shrink-0">🔊</button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {["ALL", "A0", "A1", "A2", "B1", "B2", "C1", "C2"].map((lv) => (
                  <button key={lv} type="button" onClick={() => setLevelFilter(lv)} className={`btn btn-sm ${levelFilter === lv ? "btn-primary" : "btn-ghost"}`}>
                    {lv}
                  </button>
                ))}
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredLessons.map((l) => (
                  <button key={l.slug} type="button" onClick={() => setActiveLessonSlug(l.slug)} className="card p-5 text-start hover:border-[var(--brand)] transition">
                    <div className="flex items-center justify-between">
                      <span className="chip">{l.levelId}</span>
                      <span className="text-xs muted">⏱ {l.minutes}m</span>
                    </div>
                    <div className="font-black text-base mt-3">{pick(l.titleEn, l.titleAr)}</div>
                    <p className="text-xs muted mt-1.5 line-clamp-2">{pick(l.summaryEn, l.summaryAr)}</p>
                  </button>
                ))}
              </div>
            </div>
          )
        )}

        {section === "/app/practice" && currentCard && (
          <div className="max-w-lg mx-auto card p-6 text-center space-y-4">
            <div className="flex items-center justify-between">
              <span className="chip">{pick("Offline Flashcard", "بطاقة أوفلاين")}</span>
              <button type="button" onClick={() => speak(currentCard.es)} className="btn btn-ghost btn-sm">🔊 {pick("Listen", "استمع")}</button>
            </div>
            <div className="text-3xl font-black py-4" dir="ltr">{currentCard.es}</div>
            {revealed ? (
              <div className="rounded-2xl soft p-4 space-y-1">
                <div className="font-bold text-base">{pick(currentCard.en, currentCard.ar)}</div>
                {currentCard.ex && <div className="text-xs muted" dir="ltr">{currentCard.ex}</div>}
              </div>
            ) : (
              <button type="button" onClick={() => setRevealed(true)} className="btn btn-primary w-full">
                {pick("Show answer", "أظهر الإجابة")}
              </button>
            )}
            <button
              type="button"
              onClick={() => { setRevealed(false); setPracticeIdx((i) => i + 1); }}
              className="btn btn-ghost w-full"
            >
              {pick("Next word", "الكلمة التالية")} →
            </button>
          </div>
        )}

        {section === "/app/plan" && <PlanView />}

        {(section === "/app/vocabulary" || section === "/app/translate") && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(savedWords.length ? savedWords : practiceDeck.slice(0, 24).map((w, i) => ({ id: i, spanish: w.es, arabic: w.ar, english: w.en, exampleEs: w.ex }))).map((w) => (
              <div key={w.id} className="card p-4 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-black text-base" dir="ltr">{w.spanish}</div>
                  <div className="text-xs muted">{pick(w.english, w.arabic)}</div>
                </div>
                <button type="button" onClick={() => speak(w.spanish)} className="btn btn-ghost btn-sm !px-2.5 shrink-0">🔊</button>
              </div>
            ))}
          </div>
        )}

        {section === "/app/settings" && (
          <div className="space-y-4 max-w-2xl">
            <section className="card p-5">
              <CharacterSelector inline />
            </section>
            <section className="card p-5 space-y-3">
              <h2 className="font-black text-base">{pick("Appearance & language", "المظهر واللغة")}</h2>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={toggleTheme} className="btn btn-ghost btn-sm">
                  {theme === "light" ? "☾ " + pick("Dark mode", "الوضع الداكن") : "☀ " + pick("Light mode", "الوضع الفاتح")}
                </button>
                <button type="button" onClick={() => setLang(lang === "en" ? "ar" : "en")} className="btn btn-ghost btn-sm">
                  {lang === "en" ? "العربية" : "English"}
                </button>
                <button type="button" onClick={() => speak("Che, qué bueno practicar español juntos hoy.")} className="btn btn-outline btn-sm">
                  🔊 {pick("Test Audio", "اختبار الصوت")}
                </button>
              </div>
            </section>
            <section className="card p-5 flex items-center justify-between gap-3">
              <div className="text-sm font-bold">{user.name} · {user.email}</div>
              <button type="button" onClick={() => setUser(null)} className="btn btn-ghost btn-sm">
                {pick("Sign out", "تسجيل الخروج")}
              </button>
            </section>
          </div>
        )}
      </div>
    </Shell>
  );
}
