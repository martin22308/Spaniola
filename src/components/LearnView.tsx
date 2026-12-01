"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";
import { cachedLesson, cacheLesson } from "@/lib/offline";
import { getOfflineCompletedLessonIds, syncLessonsForOffline } from "@/lib/offline-curriculum";
import { computeCefrUnlockMap } from "@/lib/progression";

type Props = {
  levels: { id: string; titleEn: string; titleAr: string; descriptionEn: string; descriptionAr: string; status: string; color: string }[];
  units: { id: number; levelId: string; titleEn: string; titleAr: string; descriptionEn: string; descriptionAr: string; status: string; orderIndex: number }[];
  lessons: { id: number; slug: string; unitId: number; titleEn: string; titleAr: string; summaryEn: string; summaryAr: string; cefr: string; minutes: number; published: boolean; objectives: string[]; orderIndex: number; completed: boolean }[];
  packages: { lessonId: number; sizeKb: number; version: number }[];
};

export function LearnView({ levels, units, lessons, packages }: Props) {
  const { pick, toast, online } = useApp();
  const [active, setActive] = useState("A0");
  const [cached, setCached] = useState<Set<number>>(new Set());
  const [offlineDone, setOfflineDone] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState<number | null>(null);
  const [downloadingLevel, setDownloadingLevel] = useState(false);
  const [downloadingAll, setDownloadingAll] = useState(false);

  useEffect(() => {
    void syncLessonsForOffline().then(() => {
      Promise.all(lessons.map((l) => cachedLesson(l.id))).then((rows) =>
        setCached(new Set(rows.filter(Boolean).map((r) => Number(r!.id)))),
      );
    });
    getOfflineCompletedLessonIds().then(setOfflineDone).catch(() => undefined);
  }, [lessons]);

  const mergedLessons = lessons.map((l) => ({ ...l, completed: l.completed || offlineDone.has(l.id) }));
  const unlockMap = computeCefrUnlockMap(mergedLessons);
  const activeUnlock = unlockMap[active] ?? { unlocked: true, prerequisite: null, remaining: 0 };
  const level = levels.find((l) => l.id === active) ?? levels[0];
  const levelUnits = units.filter((u) => u.levelId === active);
  const levelLessons = mergedLessons.filter((l) => l.cefr === active);
  const done = levelLessons.filter((l) => l.completed).length;
  const pct = levelLessons.length ? Math.round((done / levelLessons.length) * 100) : 0;
  const cachedInLevel = levelLessons.filter((l) => cached.has(l.id)).length;

  async function warmRouteCache(id: number) {
    if (typeof window === "undefined" || !("caches" in window)) return;
    try {
      const cache = await window.caches.open("martinto-v16");
      await Promise.allSettled([
        cache.add(`/api/lessons/${id}`),
        cache.add(`/app/lesson/${id}`),
      ]);
    } catch {
      /* ignore cache storage restrictions */
    }
  }

  async function download(id: number) {
    setBusy(id);
    try {
      const res = await fetch(`/api/lessons/${id}`);
      if (!res.ok) throw new Error("download failed");
      const data = await res.json();
      await cacheLesson(data.lesson);
      void warmRouteCache(id);
      setCached((s) => new Set(s).add(id));
      toast(pick("Lesson saved for offline use", "تم حفظ الدرس للاستخدام بدون اتصال"));
    } catch {
      toast(pick("Could not download this lesson", "تعذّر تنزيل الدرس"), "error");
    }
    setBusy(null);
  }

  async function downloadLevel() {
    if (!online) {
      toast(pick("Reconnect to download lessons", "أعد الاتصال لتنزيل الدروس"), "error");
      return;
    }
    setDownloadingLevel(true);
    let saved = 0;
    for (const l of levelLessons) {
      if (!l.published) continue;
      try {
        const res = await fetch(`/api/lessons/${l.id}`);
        if (!res.ok) continue;
        const data = await res.json();
        await cacheLesson(data.lesson);
        void warmRouteCache(l.id);
        setCached((s) => new Set(s).add(l.id));
        saved++;
      } catch {
        /* skip failed lesson */
      }
    }
    setDownloadingLevel(false);
    toast(
      saved
        ? `${saved} ${pick(`${active} lessons saved offline`, `درس من مستوى ${active} محفوظ بدون اتصال`)}`
        : pick("Could not download lessons", "تعذّر تنزيل الدروس"),
      saved ? "ok" : "error",
    );
  }

  async function downloadAllLevels() {
    setDownloadingAll(true);
    try {
      const count = await syncLessonsForOffline();
      const rows = await Promise.all(lessons.map((l) => cachedLesson(l.id)));
      setCached(new Set(rows.filter(Boolean).map((r) => Number(r!.id))));
      toast(
        pick(
          `All ${count || lessons.length} lessons (A0–C2) saved for offline use!`,
          `تم حفظ جميع الدروس (${count || lessons.length} درساً من A0 إلى C2) للعمل بدون إنترنت!`,
        ),
      );
    } catch {
      toast(pick("Could not sync offline lessons", "تعذّر حفظ الدروس أوفلاين"), "error");
    }
    setDownloadingAll(false);
  }

  return (
    <div className="space-y-6 pop">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm muted font-semibold">{pick("Your route to fluency", "طريقك إلى الطلاقة")}</p>
          <h1 className="text-3xl md:text-4xl font-black mt-1">{pick("CEFR learning path", "مسار التعلّم الأوروبي")}</h1>
          <p className="muted mt-2 max-w-2xl text-sm">
            {pick(
              `${lessons.length} complete lessons across A0 Preparatory through C2 Mastery (A0–C2), organized into real-life situations with bilingual dialogues, grammar, audio and interactive quizzes.`,
              `${lessons.length} درساً متكاملاً من المستوى التمهيدي A0 وحتى الإتقان التام C2، منظّمة حول مواقف حياتية واقعية مع حوارات ثنائية اللغة وقواعد ونطق واختبارات تفاعلية.`,
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="chip !bg-emerald-500/12 !text-emerald-600 dark:!text-emerald-300">
            ✓ {cached.size}/{lessons.length} {pick("offline ready", "جاهز أوفلاين")}
          </span>
          <button
            type="button"
            onClick={downloadAllLevels}
            disabled={downloadingAll}
            className="btn btn-primary btn-sm"
          >
            {downloadingAll
              ? pick("Saving all…", "جاري الحفظ…")
              : `↓ ${pick("Download all A0–C2 offline", "تحميل كل المراحل أوفلاين")}`}
          </button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        {levels.map((l) => {
          const ls = mergedLessons.filter((x) => x.cefr === l.id);
          const n = ls.filter((x) => x.completed).length;
          const info = unlockMap[l.id];
          const unlocked = info?.unlocked ?? true;
          return (
            <button
              key={l.id}
              onClick={() => setActive(l.id)}
              className={`shrink-0 rounded-2xl border px-5 py-3 text-start transition ${
                active === l.id
                  ? "border-[var(--brand)] bg-indigo-500/10"
                  : unlocked
                    ? "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--brand)]"
                    : "border-[var(--border)] bg-[var(--surface)] opacity-70"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-lg font-black">{l.id}</span>
                <span className={`chip !py-0.5 ${!unlocked ? "!bg-amber-500/15 !text-amber-700 dark:!text-amber-300" : ""}`}>
                  {unlocked ? (l.status === "published" ? pick("Unlocked", "مفتوح") : pick("Roadmap", "قيد التحضير")) : `🔒 ${pick("Locked", "مقفل")}`}
                </span>
              </div>
              <div className="text-xs muted mt-1">
                {n}/{ls.length} {pick("lessons", "دروس")}
              </div>
            </button>
          );
        })}
      </div>

      <section className="card p-4 sm:p-6 md:p-8">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5 justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="chip">
                {level.id} · {pick(level.status === "published" ? "Published" : "Planned", level.status === "published" ? "منشور" : "مخطط")}
              </span>
              <span className="chip">
                {levelUnits.length} {pick("units", "وحدات")} · {levelLessons.length} {pick("lessons", "دروس")}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black">{pick(level.titleEn, level.titleAr)}</h2>
            <p className="muted text-sm mt-1 max-w-xl">{pick(level.descriptionEn, level.descriptionAr)}</p>
          </div>
          <div className="flex flex-col items-start sm:items-end gap-3 w-full sm:w-auto">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <div className="text-2xl sm:text-3xl font-black">{pct}%</div>
              <div className="flex-1 sm:w-36">
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${pct}%` }} />
                </div>
                <div className="text-xs muted mt-1">
                  {done}/{levelLessons.length} {pick("complete", "مكتمل")}
                </div>
              </div>
            </div>
            <button
              onClick={downloadLevel}
              disabled={downloadingLevel || !online}
              className="btn btn-ghost btn-sm"
            >
              {downloadingLevel
                ? "…"
                : cachedInLevel === levelLessons.length && levelLessons.length > 0
                  ? `✓ ${pick(`All ${active} offline`, `كل ${active} بدون اتصال`)}`
                  : `↓ ${pick(`Download ${active}`, `تنزيل مستوى ${active}`)} (${cachedInLevel}/${levelLessons.length})`}
            </button>
          </div>
        </div>
        {!activeUnlock.unlocked && (
          <div className="mt-5 rounded-2xl bg-amber-500/12 border border-amber-500/35 p-4 text-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              🔒{" "}
              {pick(
                `Complete all ${activeUnlock.prerequisite} lessons first (${unlockMap[activeUnlock.prerequisite ?? "A1"]?.doneCount ?? 0}/${unlockMap[activeUnlock.prerequisite ?? "A1"]?.totalCount ?? 0}) to unlock ${active}.`,
                `أكمل جميع دروس مستوى ${activeUnlock.prerequisite} أولاً (${unlockMap[activeUnlock.prerequisite ?? "A1"]?.doneCount ?? 0}/${unlockMap[activeUnlock.prerequisite ?? "A1"]?.totalCount ?? 0}) لفتح مستوى ${active}.`,
              )}
            </div>
            {activeUnlock.prerequisite && (
              <button type="button" onClick={() => setActive(activeUnlock.prerequisite!)} className="btn btn-primary btn-sm">
                {pick(`Go to ${activeUnlock.prerequisite}`, `انتقل إلى ${activeUnlock.prerequisite}`)} →
              </button>
            )}
          </div>
        )}
        {level.status !== "published" && (
          <div className="mt-5 rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 text-sm">
            🚧{" "}
            {pick(
              "Some content in this level is still in draft. Published lessons below are ready for full practice.",
              "بعض محتوى هذا المستوى قيد المراجعة. الدروس المنشورة أدناه جاهزة للتدريب الكامل.",
            )}
          </div>
        )}
      </section>

      {levelUnits.map((unit) => {
        const list = levelLessons.filter((l) => l.unitId === unit.id);
        if (!list.length) return null;
        return (
          <section key={unit.id}>
            <div className="flex flex-wrap items-end justify-between gap-2 mb-3">
              <div className="min-w-0 flex-1">
                <h3 className="font-black text-lg sm:text-xl">{pick(unit.titleEn, unit.titleAr)}</h3>
                <p className="text-sm muted">{pick(unit.descriptionEn, unit.descriptionAr)}</p>
              </div>
              <span className="chip shrink-0">
                {list.length} {pick("lessons", "دروس")}
              </span>
            </div>
            <div className="grid md:grid-cols-2 gap-3">
              {list.map((l, i) => {
                const pkg = packages.find((p) => p.lessonId === l.id);
                return (
                  <div key={l.id} className="card p-4 sm:p-5 lesson-card">
                    <div className="flex items-start gap-4">
                      <div
                        className={`shrink-0 w-11 h-11 rounded-2xl grid place-items-center font-black ${
                          l.completed ? "bg-emerald-500/15 text-emerald-600" : "soft text-[var(--brand)]"
                        }`}
                      >
                        {l.completed ? "✓" : String(i + 1).padStart(2, "0")}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="chip">{l.cefr}</span>
                          <span className="text-xs muted">
                            ⏱ {l.minutes} {pick("min", "د")}
                          </span>
                          {!l.published && (
                            <span className="chip !bg-amber-500/15 !text-amber-600">{pick("Preview", "معاينة")}</span>
                          )}
                          {cached.has(l.id) && (
                            <span className="chip !bg-emerald-500/15 !text-emerald-600">
                              ↓ {pick("Offline", "بدون اتصال")}
                            </span>
                          )}
                        </div>
                        <h4 className="font-bold mt-2">{pick(l.titleEn, l.titleAr)}</h4>
                        <p className="text-sm muted mt-1 text-[13px]">{pick(l.summaryEn, l.summaryAr)}</p>
                        <div className="mt-3 text-xs muted">
                          <b className="text-[var(--text)]">{pick("You'll learn:", "ستتعلّم:")}</b>{" "}
                          {l.objectives.slice(0, 2).join(" · ")}
                        </div>
                        <div className="flex gap-2 mt-4 flex-wrap">
                          {activeUnlock.unlocked ? (
                            <Link href={`/app/lesson/${l.id}`} className="btn btn-primary btn-sm">
                              {l.completed ? pick("Review lesson", "راجع الدرس") : pick("Start lesson", "ابدأ الدرس")} →
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toast(pick(`Finish ${activeUnlock.prerequisite} first to unlock ${active}`, `أكمل ${activeUnlock.prerequisite} أولاً لفتح ${active}`), "error")}
                              className="btn btn-ghost btn-sm opacity-75"
                            >
                              🔒 {pick(`Locked (${activeUnlock.prerequisite} required)`, `مقفل (يتطلب ${activeUnlock.prerequisite})`)}
                            </button>
                          )}
                          <button
                            disabled={busy === l.id}
                            onClick={() => download(l.id)}
                            className="btn btn-ghost btn-sm"
                          >
                            {busy === l.id
                              ? "…"
                              : cached.has(l.id)
                                ? `✓ ${pick("Downloaded", "تم التنزيل")}`
                                : `↓ ${pick("Download", "تنزيل")} · ${pkg?.sizeKb ?? 12} KB`}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
