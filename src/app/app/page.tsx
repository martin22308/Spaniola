import { and, asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { achievements, activities, conversationProgress, learningPlans, lessons, practiceCards, practiceSessions, progress, reviewCards, units, users, vocabulary } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/seed";
import { levelFromXp } from "@/lib/learning";
import { dailyWord } from "@/lib/curriculum";
import { conversationForDay, type Cefr } from "@/lib/conversations";
import { buildPlanSchedule, dayKey, summarisePlan, TOTAL_PLAN_DAYS } from "@/lib/plan";
import { DashboardView } from "@/components/DashboardView";

export const dynamic = "force-dynamic";

const offsetDay = (offset: number) => dayKey(new Date(Date.now() + offset * 86400000));

export default async function DashboardPage() {
  const [, user] = await Promise.all([ensureSeeded(), getCurrentUser()]);
  const lessonRows = await db
    .select({ id: lessons.id, slug: lessons.slug, titleEn: lessons.titleEn, titleAr: lessons.titleAr, summaryEn: lessons.summaryEn, summaryAr: lessons.summaryAr, cefr: lessons.cefr, minutes: lessons.minutes, orderIndex: lessons.orderIndex, published: lessons.published, unitTitleEn: units.titleEn })
    .from(lessons)
    .innerJoin(units, eq(units.id, lessons.unitId))
    .orderBy(asc(lessons.orderIndex));
  const published = lessonRows.filter((l) => l.published);
  const today = new Date();
  const todayKey = dayKey(today);

  const [planRow, conversationRows] = await Promise.all([
    user ? db.select().from(learningPlans).where(eq(learningPlans.userId, user.id)).limit(1) : Promise.resolve([]),
    user ? db.select().from(conversationProgress).where(eq(conversationProgress.userId, user.id)) : Promise.resolve([]),
  ]);
  const plan = planRow[0] ?? { startDate: todayKey, totalDays: TOTAL_PLAN_DAYS, dailyMinutes: 30, pace: "balanced" };
  const schedule = buildPlanSchedule(published.map((l) => ({ ...l, levelId: l.cefr })), new Date(`${plan.startDate}T00:00:00Z`), plan.totalDays);
  const completedLessonIds = new Set<number>();
  const planSummary = summarisePlan(schedule, plan.startDate, plan.dailyMinutes, plan.pace, completedLessonIds, conversationRows.filter((c) => c.bestScore >= 50).length, today);

  const todays = conversationForDay(todayKey, [planSummary.today.level as Cefr]);
  const dailyConversation = (todays[0] ?? conversationForDay(todayKey)[0]);
  const spokeToday = conversationRows.some((c) => c.day === todayKey);

  const speaking = {
    todayId: dailyConversation?.id ?? "",
    todayEn: dailyConversation?.situationEn ?? "",
    todayAr: dailyConversation?.situationAr ?? "",
    todayIcon: dailyConversation?.icon ?? "◉",
    todayLevel: (dailyConversation?.level ?? "A1") as Cefr,
    streak: speakingStreak(conversationRows.map((c) => c.day)),
    spokeToday,
    totalDays: new Set(conversationRows.map((c) => c.day)).size,
    totalTurns: conversationRows.reduce((n, c) => n + c.turnsSpoken, 0),
  };

  if (!user) {
    return <DashboardView
      user={null}
      stats={{ minutes: 0, words: 0, due: 0, completed: 0, total: published.length }}
      activities={[]}
      badges={[]}
      nextLesson={published[0] ? { ...published[0], completed: false } : null}
      recommended={published.slice(1, 4).map((l) => ({ ...l, completed: false }))}
      rank={{ level: 1, title: "Explorer" }}
      practice={{ due: 0, sessionsToday: 0 }}
      plan={{ currentDay: planSummary.currentDay, totalDays: planSummary.totalDays, level: planSummary.today.level as Cefr, percent: 0, projectedFinish: planSummary.projectedFinish, tasks: planSummary.today.tasks }}
      speaking={speaking}
      word={dailyWord}
    />;
  }

  const [p, recent, badges, due, wordCount, practiceDue, practiceToday] = await Promise.all([
    db.select().from(progress).where(eq(progress.userId, user.id)),
    db.select().from(activities).where(and(eq(activities.userId, user.id), sql`${activities.day} >= ${offsetDay(-6)}`)).orderBy(asc(activities.day)),
    db.select({ code: achievements.code }).from(achievements).where(eq(achievements.userId, user.id)),
    db.select({ id: reviewCards.id }).from(reviewCards).where(and(eq(reviewCards.userId, user.id), sql`${reviewCards.dueAt} <= now()`)),
    db.select({ id: vocabulary.id }).from(vocabulary).where(eq(vocabulary.userId, user.id)),
    db.select({ id: practiceCards.id }).from(practiceCards).where(and(eq(practiceCards.userId, user.id), sql`${practiceCards.dueAt} <= now()`)),
    db.select({ id: practiceSessions.id }).from(practiceSessions).where(and(eq(practiceSessions.userId, user.id), sql`${practiceSessions.completedAt} >= ${new Date(todayKey + "T00:00:00Z")}`)),
  ]);
  const completed = new Set(p.filter((x) => x.completed).map((x) => x.lessonId));
  for (const id of completed) completedLessonIds.add(id);
  const nextLesson = published.find((l) => !completed.has(l.id)) ?? published[0] ?? null;
  const recommended = published.filter((l) => !completed.has(l.id) && l.id !== nextLesson?.id).slice(0, 3);
  const summary = summarisePlan(schedule, plan.startDate, plan.dailyMinutes, plan.pace, completedLessonIds, conversationRows.filter((c) => c.bestScore >= 50).length, today);

  return <DashboardView
    user={{ name: user.name, xp: user.xp, streak: user.streak, avatar: user.avatar, nativeLang: user.nativeLang }}
    stats={{ minutes: user.minutesStudied, words: wordCount.length, due: due.length, completed: published.filter((l) => completed.has(l.id)).length, total: published.length }}
    activities={recent.map((a) => ({ day: a.day, minutes: a.minutes, xp: a.xp }))}
    badges={badges.map((b) => b.code)}
    nextLesson={nextLesson ? { ...nextLesson, completed: completed.has(nextLesson.id) } : null}
    recommended={recommended.map((l) => ({ ...l, completed: false }))}
    rank={levelFromXp(user.xp)}
    practice={{ due: practiceDue.length, sessionsToday: practiceToday.length }}
    plan={{ currentDay: summary.currentDay, totalDays: summary.totalDays, level: summary.today.level as Cefr, percent: Math.round(((summary.currentDay - 1) / summary.totalDays) * 100), projectedFinish: summary.projectedFinish, tasks: summary.today.tasks }}
    speaking={speaking}
    word={dailyWord}
  />;
}

/** Consecutive days with at least one spoken conversation, counting back from today. */
function speakingStreak(days: string[]): number {
  const unique = [...new Set(days)].sort().reverse();
  let streak = 0;
  for (const [i, day] of unique.entries()) {
    if (day === offsetDay(-i)) streak++;
    else break;
  }
  return streak;
}
