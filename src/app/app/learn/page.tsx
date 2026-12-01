import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { contentPackages, lessons, levels, progress, units } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";
import { LearnView } from "@/components/LearnView";

export const dynamic = "force-dynamic";

export default async function LearnPage() {
  const [, user] = await Promise.all([ensureSeeded(), getCurrentUser()]);
  const [levelRows, unitRows, lessonRows, packages] = await Promise.all([
    db.select().from(levels).orderBy(asc(levels.orderIndex)),
    db.select().from(units).orderBy(asc(units.orderIndex)),
    db.select().from(lessons).orderBy(asc(lessons.orderIndex)),
    db.select().from(contentPackages),
  ]);
  const done = user ? new Set((await db.select().from(progress).where(eq(progress.userId, user.id))).filter((p) => p.completed).map((p) => p.lessonId)) : new Set<number>();
  return <LearnView
    levels={levelRows.map((l) => ({ id: l.id, titleEn: l.titleEn, titleAr: l.titleAr, descriptionEn: l.descriptionEn, descriptionAr: l.descriptionAr, status: l.status, color: l.color }))}
    units={unitRows.map((u) => ({ id: u.id, levelId: u.levelId, titleEn: u.titleEn, titleAr: u.titleAr, descriptionEn: u.descriptionEn, descriptionAr: u.descriptionAr, status: u.status, orderIndex: u.orderIndex }))}
    lessons={lessonRows.map((l) => ({ id: l.id, slug: l.slug, unitId: l.unitId, titleEn: l.titleEn, titleAr: l.titleAr, summaryEn: l.summaryEn, summaryAr: l.summaryAr, cefr: l.cefr, minutes: l.minutes, published: l.published, objectives: l.objectives, orderIndex: l.orderIndex, completed: done.has(l.id) }))}
    packages={packages.map((p) => ({ lessonId: p.lessonId, sizeKb: p.sizeKb, version: p.version }))}
  />;
}
