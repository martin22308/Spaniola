import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  aiConfigs,
  contentPackages,
  lessons,
  levels,
  units,
  users,
} from "@/db/schema";
import { allLessons, levels as levelSeeds, units as unitSeeds } from "@/lib/curriculum";
import { hashPassword } from "@/lib/auth";
import { ensureSchema } from "@/lib/ensure-schema";

const CURRICULUM_VERSION = 6;
const USERS_SEED_VERSION = 3;
const LEGACY_ROADMAP_UNITS = [
  "Everyday matters",
  "Opinions and situations",
  "Ideas in exchange",
  "Precision and register",
  "Full mastery",
];

let seeding: Promise<void> | null = null;

async function syncCurriculum() {
  const [versionRow] = await db
    .select()
    .from(aiConfigs)
    .where(eq(aiConfigs.key, "curriculum_version"))
    .limit(1);
  const currentVersion = Number(versionRow?.value?.version ?? 0);
  const [{ count: existingCount }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(lessons);

  if (currentVersion >= CURRICULUM_VERSION && existingCount >= allLessons.length) {
    return;
  }

  for (const [idx, lv] of levelSeeds.entries()) {
    await db
      .insert(levels)
      .values({
        id: lv.id,
        titleEn: lv.titleEn,
        titleAr: lv.titleAr,
        descriptionEn: lv.descriptionEn,
        descriptionAr: lv.descriptionAr,
        status: lv.status,
        color: lv.color,
        orderIndex: idx,
      })
      .onConflictDoUpdate({
        target: levels.id,
        set: {
          titleEn: lv.titleEn,
          titleAr: lv.titleAr,
          descriptionEn: lv.descriptionEn,
          descriptionAr: lv.descriptionAr,
          status: lv.status,
          color: lv.color,
          orderIndex: idx,
        },
      });
  }

  const existingUnits = await db.select().from(units);
  const unitIdByKey = new Map<string, number>();

  for (const [idx, u] of unitSeeds.entries()) {
    const match = existingUnits.find((row) => row.levelId === u.levelId && row.titleEn === u.titleEn);
    if (match) {
      await db
        .update(units)
        .set({
          titleAr: u.titleAr,
          descriptionEn: u.descriptionEn,
          descriptionAr: u.descriptionAr,
          orderIndex: idx,
          status: u.status,
        })
        .where(eq(units.id, match.id));
      unitIdByKey.set(u.key, match.id);
    } else {
      const [inserted] = await db
        .insert(units)
        .values({
          levelId: u.levelId,
          titleEn: u.titleEn,
          titleAr: u.titleAr,
          descriptionEn: u.descriptionEn,
          descriptionAr: u.descriptionAr,
          orderIndex: idx,
          status: u.status,
        })
        .returning({ id: units.id });
      unitIdByKey.set(u.key, inserted.id);
    }
  }

  for (const [idx, l] of allLessons.entries()) {
    const unitId = unitIdByKey.get(l.unitKey);
    if (!unitId) continue;
    const [row] = await db
      .insert(lessons)
      .values({
        slug: l.slug,
        unitId,
        titleEn: l.titleEn,
        titleAr: l.titleAr,
        summaryEn: l.summaryEn,
        summaryAr: l.summaryAr,
        cefr: l.levelId,
        orderIndex: idx,
        minutes: l.minutes,
        objectives: l.objectives,
        content: l.content,
        published: l.published,
      })
      .onConflictDoUpdate({
        target: lessons.slug,
        set: {
          unitId,
          titleEn: l.titleEn,
          titleAr: l.titleAr,
          summaryEn: l.summaryEn,
          summaryAr: l.summaryAr,
          cefr: l.levelId,
          orderIndex: idx,
          minutes: l.minutes,
          objectives: l.objectives,
          content: l.content,
          published: l.published,
        },
      })
      .returning({ id: lessons.id });

    const sizeKb = Math.round(JSON.stringify(l.content).length / 1024) + 8;
    await db
      .insert(contentPackages)
      .values({ lessonId: row.id, version: CURRICULUM_VERSION, sizeKb })
      .onConflictDoUpdate({
        target: contentPackages.lessonId,
        set: { version: CURRICULUM_VERSION, sizeKb, publishedAt: new Date() },
      });
  }

  // Remove obsolete lessons and units replaced by the AVE Global curriculum.
  const activeSlugs = allLessons.map((l) => l.slug);
  if (activeSlugs.length) {
    await db.delete(lessons).where(notInArray(lessons.slug, activeSlugs));
  }
  const activeUnitIds = [...unitIdByKey.values()];
  if (activeUnitIds.length) {
    await db.delete(units).where(notInArray(units.id, activeUnitIds));
  }
  const staleUnits = existingUnits.filter((u) => LEGACY_ROADMAP_UNITS.includes(u.titleEn));
  if (staleUnits.length) {
    const staleIds = staleUnits.map((u) => u.id);
    const stillUsed = await db
      .select({ unitId: lessons.unitId })
      .from(lessons)
      .where(inArray(lessons.unitId, staleIds));
    const usedSet = new Set(stillUsed.map((r) => r.unitId));
    const unusedIds = staleIds.filter((id) => !usedSet.has(id));
    if (unusedIds.length) {
      await db.delete(units).where(and(inArray(units.id, unusedIds)));
    }
  }

  await db
    .insert(aiConfigs)
    .values({
      key: "curriculum_version",
      value: { version: CURRICULUM_VERSION, lessonCount: allLessons.length },
    })
    .onConflictDoUpdate({
      target: aiConfigs.key,
      set: {
        value: { version: CURRICULUM_VERSION, lessonCount: allLessons.length },
        updatedAt: new Date(),
      },
    });
}

function isUndefinedTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const e = error as { code?: string; message?: string; cause?: unknown };
  if (e.code === "42P01") return true;
  if (typeof e.message === "string" && e.message.includes("does not exist")) return true;
  return isUndefinedTableError(e.cause);
}

async function seedAll() {
  let seedState: { value: Record<string, unknown> } | undefined;
  try {
    [seedState] = await db
      .select()
      .from(aiConfigs)
      .where(eq(aiConfigs.key, "seed_state"))
      .limit(1);
  } catch (error) {
    if (isUndefinedTableError(error)) {
      await ensureSchema();
    } else {
      throw error;
    }
  }
  if (
    Number(seedState?.value?.curriculumVersion ?? 0) >= CURRICULUM_VERSION &&
    Number(seedState?.value?.usersVersion ?? 0) >= USERS_SEED_VERSION
  ) {
    return;
  }

  await ensureSchema();
  await syncCurriculum();

  const allowedEmails = ["michael@spaniola.app", "martina@spaniola.app"];
  await db.delete(users).where(notInArray(users.email, allowedEmails));

  const presetAccounts = [
    {
      email: "michael@spaniola.app",
      passwordHash: hashPassword("Michael@2026"),
      name: "Michael",
      role: "learner",
      nativeLang: "ar",
      goal: "conversation",
      targetLevel: "C2",
      avatar: "🦅",
    },
    {
      email: "martina@spaniola.app",
      passwordHash: hashPassword("Martina@2026"),
      name: "Martina",
      role: "learner",
      nativeLang: "ar",
      goal: "conversation",
      targetLevel: "C2",
      avatar: "🦋",
    },
  ];

  for (const account of presetAccounts) {
    await db
      .insert(users)
      .values(account)
      .onConflictDoUpdate({
        target: users.email,
        set: {
          name: account.name,
          role: account.role,
          passwordHash: account.passwordHash,
        },
      });
  }

  await db
    .insert(aiConfigs)
    .values({
      key: "seed_state",
      value: { curriculumVersion: CURRICULUM_VERSION, usersVersion: USERS_SEED_VERSION },
    })
    .onConflictDoUpdate({
      target: aiConfigs.key,
      set: {
        value: { curriculumVersion: CURRICULUM_VERSION, usersVersion: USERS_SEED_VERSION },
        updatedAt: new Date(),
      },
    });
}

export async function ensureSeeded() {
  if (!seeding) {
    seeding = seedAll().catch((error) => {
      seeding = null;
      throw error;
    });
  }
  await seeding;
}
