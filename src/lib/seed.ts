import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  achievements,
  activities,
  aiConfigs,
  contentPackages,
  conversations,
  lessons,
  levels,
  progress,
  reviewCards,
  translations,
  units,
  users,
  vocabulary,
} from "@/db/schema";
import { allLessons, levels as levelSeeds, units as unitSeeds } from "@/lib/curriculum";
import { hashPassword } from "@/lib/auth";

const CURRICULUM_VERSION = 6;
const LEGACY_ROADMAP_UNITS = [
  "Everyday matters",
  "Opinions and situations",
  "Ideas in exchange",
  "Precision and register",
  "Full mastery",
];

let seeding: Promise<void> | null = null;

const dayKey = (offset: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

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

async function seedAll() {
  await syncCurriculum();

  const demo = await db.select().from(users).where(eq(users.email, "demo@lingua.app")).limit(1);
  if (demo.length) {
    const existingProgress = await db.select({ id: progress.id }).from(progress).where(eq(progress.userId, demo[0].id)).limit(1);
    if (!existingProgress.length) {
      const lessonRows = await db
        .select()
        .from(lessons)
        .where(eq(lessons.published, true))
        .orderBy(lessons.orderIndex);
      for (const [i, l] of lessonRows.slice(0, 5).entries()) {
        await db
          .insert(progress)
          .values({
            userId: demo[0].id,
            lessonId: l.id,
            completed: i < 4,
            bestScore: i < 4 ? 78 + i * 4 : 0,
            attempts: i < 4 ? 2 : 1,
            lastStudiedAt: new Date(Date.now() - i * 86400000),
          })
          .onConflictDoNothing();
      }
    }
  }
  if (!demo.length) {
    const [insertedDemo] = await db
      .insert(users)
      .values({
        email: "demo@lingua.app",
        passwordHash: hashPassword("demo1234"),
        name: "Layla",
        nativeLang: "ar",
        goal: "conversation",
        targetLevel: "B2",
        role: "learner",
        avatar: "🌙",
        xp: 1280,
        streak: 12,
        lastStudyDate: dayKey(0),
        minutesStudied: 486,
      })
      .onConflictDoNothing({ target: users.email })
      .returning({ id: users.id });
    if (insertedDemo) {
      const demoUser = insertedDemo;
    const lessonRows = await db
      .select()
      .from(lessons)
      .where(eq(lessons.published, true))
      .orderBy(lessons.orderIndex);
    for (const [i, l] of lessonRows.slice(0, 5).entries()) {
      await db
        .insert(progress)
        .values({
          userId: demoUser.id,
          lessonId: l.id,
          completed: i < 4,
          bestScore: i < 4 ? 78 + i * 4 : 0,
          attempts: i < 4 ? 2 : 1,
          lastStudiedAt: new Date(Date.now() - i * 86400000),
        })
        .onConflictDoNothing();
    }
    const minutes = [25, 18, 32, 14, 41, 22, 28];
    for (let i = 6; i >= 0; i--) {
      const n = minutes[6 - i];
      await db
        .insert(activities)
        .values({
          userId: demoUser.id,
          day: dayKey(-i),
          minutes: n,
          xp: n * 4,
          lessons: i === 0 ? 0 : 3 - (i % 3),
          exercises: n,
          correct: Math.round(n * 0.82),
        })
        .onConflictDoNothing();
    }
    const sampleWords = [
      ["hola", "مرحباً", "hello", "interjection", "A1", "¡Hola! ¿Cómo estás?"],
      ["gracias", "شكراً", "thank you", "interjection", "A1", "Muchas gracias."],
      ["la cuenta", "الفاتورة", "the bill", "noun", "A1", "La cuenta, por favor."],
      ["el billete", "التذكرة", "ticket", "noun", "A1", "Un billete a Madrid, por favor."],
      ["aprovechar", "استغلّ", "to make the most of", "verb", "B1", "Aprovecha el día."],
      ["la habitación", "الغرفة", "room", "noun", "A1", "Quiero una habitación doble."],
      ["mejor", "أفضل", "better", "adjective", "A1", "Es mejor así."],
      ["la fiebre", "الحمى", "fever", "noun", "A1", "Tengo fiebre."],
    ];
    const inserted = await db
      .insert(vocabulary)
      .values(
        sampleWords.map(([es, ar, en, pos, cefr, ex]) => ({
          userId: demoUser.id,
          spanish: es,
          arabic: ar,
          english: en,
          partOfSpeech: pos,
          cefr,
          exampleEs: ex,
          exampleEn: en,
          notes: "Saved from a lesson",
        })),
      )
      .returning({ id: vocabulary.id });
    for (const [i, v] of inserted.entries()) {
      await db
        .insert(reviewCards)
        .values({
          userId: demoUser.id,
          vocabularyId: v.id,
          ease: 2.5,
          intervalDays: i < 3 ? 1 : 3,
          repetitions: i < 3 ? 2 : 4,
          lapses: i === 5 ? 1 : 0,
          dueAt: new Date(Date.now() + (i < 4 ? -1 : i) * 86400000),
          lastGrade: i % 4,
        })
        .onConflictDoNothing();
    }
    for (const code of ["first-steps", "streak-7", "word-collector"]) {
      await db.insert(achievements).values({ userId: demoUser.id, code }).onConflictDoNothing();
    }
    await db.insert(translations).values([
      {
        userId: demoUser.id,
        sourceLang: "es",
        targetLang: "ar",
        sourceText: "Buenos días",
        translatedText: "صباح الخير",
        favorite: true,
      },
      {
        userId: demoUser.id,
        sourceLang: "en",
        targetLang: "es",
        sourceText: "Where is the station?",
        translatedText: "¿Dónde está la estación?",
      },
    ]);
    await db.insert(conversations).values({
      userId: demoUser.id,
      title: "Café en Madrid",
      scenario: "cafe",
      level: "A1",
      mode: "rule-based",
      messages: [
        { role: "tutor", text: "¡Hola! Bienvenida al café. ¿Qué desea tomar?", at: new Date().toISOString() },
        { role: "learner", text: "Quiero un café con leche, por favor.", at: new Date().toISOString() },
        {
          role: "tutor",
          text: "¡Muy bien! Aquí tiene. ¿Algo más?",
          tip: "Natural and correct — «quiero» is understood, «quisiera» sounds softer.",
          at: new Date().toISOString(),
        },
      ],
    });
    }
  }

  const admin = await db.select().from(users).where(eq(users.email, "admin@lingua.app")).limit(1);
  if (!admin.length) {
    await db
      .insert(users)
      .values({
        email: "admin@lingua.app",
        passwordHash: hashPassword("admin1234"),
        name: "Lingua Admin",
        role: "admin",
        nativeLang: "en",
        avatar: "✨",
      })
      .onConflictDoNothing({ target: users.email });
  }
  await db.execute(sql`select 1`);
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
