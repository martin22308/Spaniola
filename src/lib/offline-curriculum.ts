"use client";

import type { LessonContent } from "@/db/schema";
import { allLessons } from "@/lib/curriculum";
import { cachedLesson, offline } from "@/lib/offline";

export type OfflineLessonRecord = {
  id: number;
  slug: string;
  titleEn: string;
  titleAr: string;
  summaryEn: string;
  summaryAr: string;
  cefr: string;
  minutes: number;
  objectives: string[];
  content: LessonContent;
  published: boolean;
};

type ApiLessonSummary = {
  id: number;
  slug: string;
  titleEn: string;
  titleAr: string;
  summaryEn: string;
  summaryAr: string;
  cefr: string;
  minutes: number;
  objectives: string[];
  published: boolean;
  orderIndex: number;
  completed?: boolean;
};

const SEED_MAP = new Map(allLessons.map((l) => [l.slug, l]));
export const LESSON_INDEX_META_KEY = "curriculum:lesson-index:v6";
const INDEX_KEY = LESSON_INDEX_META_KEY;

/**
 * Syncs all 105 complete lessons (A0–C2) into IndexedDB using a single lightweight /api/lessons
 * index request paired with the bundled AVE Global & A0 curriculum content.
 */
export async function syncLessonsForOffline(): Promise<number> {
  if (typeof window === "undefined") return 0;
  try {
    const existingMeta = await offline.get<{ id: string; count: number; cachedAt: number }>("meta", INDEX_KEY);
    const existingLessons = await offline.all<OfflineLessonRecord>("lessons");
    if (existingMeta?.count === allLessons.length && existingLessons.length >= allLessons.length) {
      return existingLessons.length;
    }

    let summaries: ApiLessonSummary[] = [];
    if (navigator.onLine) {
      const res = await fetch("/api/lessons", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as { lessons?: ApiLessonSummary[] };
        summaries = json.lessons ?? [];
      }
    }

    if (!summaries.length) {
      // Pure offline bootstrap if user hasn't synced the DB index yet
      summaries = allLessons.map((l, idx) => ({
        id: idx + 1,
        slug: l.slug,
        titleEn: l.titleEn,
        titleAr: l.titleAr,
        summaryEn: l.summaryEn,
        summaryAr: l.summaryAr,
        cefr: l.levelId,
        minutes: l.minutes,
        objectives: l.objectives,
        published: l.published,
        orderIndex: idx,
      }));
    }

    const idToSlug: Record<string, string> = {};
    const now = Date.now();
    const records: Record<string, unknown>[] = [];
    for (const row of summaries) {
      const seed = SEED_MAP.get(row.slug);
      if (!seed) continue;
      idToSlug[String(row.id)] = row.slug;
      records.push({
        id: String(row.id),
        slug: row.slug,
        titleEn: row.titleEn,
        titleAr: row.titleAr,
        summaryEn: row.summaryEn,
        summaryAr: row.summaryAr,
        cefr: row.cefr,
        minutes: row.minutes,
        objectives: row.objectives,
        content: seed.content,
        published: row.published,
        cachedAt: now,
      });
    }
    await offline.putMany("lessons", records);
    const saved = records.length;

    await offline.put("meta", {
      id: INDEX_KEY,
      count: saved,
      idToSlug,
      summaries,
      cachedAt: Date.now(),
    });
    return saved;
  } catch {
    return 0;
  }
}

export async function getOfflineLesson(idOrSlug: string | number): Promise<OfflineLessonRecord | null> {
  const key = String(idOrSlug);
  const direct = await cachedLesson(key).catch(() => undefined);
  if (direct && (direct as unknown as OfflineLessonRecord).content) {
    return { ...(direct as unknown as OfflineLessonRecord), id: Number(direct.id) };
  }

  const indexMeta = await offline.get<{ id: string; idToSlug?: Record<string, string> }>("meta", INDEX_KEY).catch(() => undefined);
  const mappedSlug = indexMeta?.idToSlug?.[key] ?? key;
  const seed = SEED_MAP.get(mappedSlug) ?? allLessons[Number(key) - 1];
  if (!seed) return null;

  return {
    id: Number(key) || allLessons.indexOf(seed) + 1,
    slug: seed.slug,
    titleEn: seed.titleEn,
    titleAr: seed.titleAr,
    summaryEn: seed.summaryEn,
    summaryAr: seed.summaryAr,
    cefr: seed.levelId,
    minutes: seed.minutes,
    objectives: seed.objectives,
    content: seed.content,
    published: seed.published,
  };
}

export async function getOfflineCompletedLessonIds(): Promise<Set<number>> {
  const outbox = await offline.all<{ entity: string; entityId: string; payload?: { completed?: boolean; score?: number } }>("outbox").catch(() => []);
  const done = new Set<number>();
  for (const ev of outbox) {
    if (ev.entity === "progress" && (ev.payload?.completed || Number(ev.payload?.score ?? 0) >= 60)) {
      const n = Number(ev.entityId);
      if (Number.isFinite(n)) done.add(n);
    }
  }
  return done;
}

export async function getOfflineLessonSummaries(): Promise<
  { id: number; cefr: string; published: boolean; completed?: boolean }[]
> {
  const indexMeta = await offline
    .get<{ id: string; summaries?: ApiLessonSummary[] }>("meta", INDEX_KEY)
    .catch(() => undefined);
  if (indexMeta?.summaries?.length) {
    return indexMeta.summaries.map((s) => ({
      id: s.id,
      cefr: s.cefr,
      published: s.published,
      completed: s.completed,
    }));
  }
  return allLessons.map((l, idx) => ({
    id: idx + 1,
    cefr: l.levelId,
    published: l.published,
  }));
}
