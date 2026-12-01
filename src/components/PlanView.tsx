"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CalendarDays, ChevronDown, Flag, LoaderCircle, MessageCircle, RefreshCw, Sparkles, Target, Trophy } from "lucide-react";
import { useApp } from "@/components/Providers";
import type { Cefr } from "@/lib/conversations";
import { allLessons } from "@/lib/curriculum";
import { offline, queueEvent } from "@/lib/offline";
import { getOfflineCompletedLessonIds, LESSON_INDEX_META_KEY } from "@/lib/offline-curriculum";
import { buildPlanSchedule, dayKey, PACE_PRESETS, summarisePlan, TOTAL_PLAN_DAYS, type DayPlan, type DayTask, type PlanSummary } from "@/lib/plan";

type PacePreset = { id: string; en: string; ar: string; minutes: number; noteEn: string; noteAr: string };
type PlanResponse = { schedule: DayPlan[]; pace: PacePreset[]; summary: PlanSummary; signedIn: boolean; plan?: { startDate: string; pace: string; dailyMinutes: number } };

async function buildOfflinePlan(userId?: number, override?: { startDate?: string; pace?: string; dailyMinutes?: number }): Promise<PlanResponse> {
  const key = `plan:${userId ?? "guest"}`;
  const cached = await offline.get<{ id: string; data: PlanResponse }>("meta", key).catch(() => undefined);
  const indexMeta = await offline.get<{ id: string; summaries?: { id: number; slug: string; cefr: string; titleEn: string; titleAr: string; minutes: number; published: boolean }[] }>("meta", LESSON_INDEX_META_KEY).catch(() => undefined);
  const completedIds = await getOfflineCompletedLessonIds();
  const basePlan = cached?.data?.plan ?? { startDate: dayKey(new Date()), pace: "balanced", dailyMinutes: 30 };
  const plan = { ...basePlan, ...override };

  if (cached?.data && !override && completedIds.size === 0) {
    return cached.data;
  }

  const planLessons = (indexMeta?.summaries?.length
    ? indexMeta.summaries.map((l) => ({ id: l.id, slug: l.slug, levelId: l.cefr, titleEn: l.titleEn, titleAr: l.titleAr, minutes: l.minutes, published: l.published }))
    : allLessons.map((l, i) => ({ id: i + 1, slug: l.slug, levelId: l.levelId, titleEn: l.titleEn, titleAr: l.titleAr, minutes: l.minutes, published: l.published })));
  const schedule = buildPlanSchedule(planLessons, new Date(`${plan.startDate}T00:00:00Z`), TOTAL_PLAN_DAYS);
  const summary = summarisePlan(schedule, plan.startDate, plan.dailyMinutes, plan.pace, completedIds, 0, new Date());
  const built: PlanResponse = { schedule, pace: [...PACE_PRESETS], summary, signedIn: Boolean(userId), plan };
  await offline.put("meta", { id: key, data: built, cachedAt: Date.now() }).catch(() => undefined);
  return built;
}

const LEVEL_TINT: Record<Cefr, string> = {
  A0: "from-teal-500/15 to-teal-500/5 border-teal-500/30",
  A1: "from-emerald-500/15 to-emerald-500/5 border-emerald-500/30",
  A2: "from-sky-500/15 to-sky-500/5 border-sky-500/30",
  B1: "from-violet-500/15 to-violet-500/5 border-violet-500/30",
  B2: "from-amber-500/15 to-amber-500/5 border-amber-500/30",
  C1: "from-rose-500/15 to-rose-500/5 border-rose-500/30",
  C2: "from-indigo-500/15 to-indigo-500/5 border-indigo-500/30",
};

const taskIcon = (type: DayTask["type"]) => type === "lesson" ? <Target size={15} /> : type === "conversation" ? <MessageCircle size={15} /> : type === "milestone" ? <Trophy size={15} /> : <RefreshCw size={15} />;

async function cachePlanMeta(id: string, data: PlanResponse) {
  await offline.put("meta", { id, data, cachedAt: Date.now() }).catch(() => undefined);
}

export function PlanView() {
  const { pick, online, toast, user } = useApp();
  const [data, setData] = useState<PlanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<Cefr | null>(null);

  const load = useCallback(async () => {
    const key = `plan:${user?.id ?? "guest"}`;
    if (navigator.onLine) {
      try {
        const res = await fetch("/api/plan", { cache: "no-store" });
        if (res.ok) {
          const incoming = (await res.json()) as PlanResponse;
          setData(incoming);
          await cachePlanMeta(key, incoming);
          setLoading(false);
          return;
        }
      } catch { /* fall back to offline plan */ }
    }
    const local = await buildOfflinePlan(user?.id);
    setData(local);
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load, online]);

  async function update(patch: Record<string, unknown>) {
    setSaving(true);
    if (online && user) {
      try {
        const res = await fetch("/api/plan", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
        if (res.ok) {
          const updated = (await res.json()) as PlanResponse;
          setData(updated);
          await cachePlanMeta(`plan:${user.id}`, updated);
          setSaving(false);
          toast(pick("Plan updated", "تم تحديث الخطة"));
          return;
        }
      } catch { /* fall back to local offline update */ }
    }
    const paceOption = PACE_PRESETS.find((p) => p.id === patch.pace);
    const override = {
      ...(typeof patch.startDate === "string" ? { startDate: patch.startDate } : {}),
      ...(typeof patch.pace === "string" ? { pace: patch.pace } : {}),
      ...(paceOption ? { dailyMinutes: paceOption.minutes } : {}),
    };
    const localUpdated = await buildOfflinePlan(user?.id, override);
    setData(localUpdated);
    await queueEvent("learning_plan", String(user?.id ?? "guest"), "update", override, user?.id);
    setSaving(false);
    toast(pick("Plan saved on this device", "تم حفظ الخطة على الجهاز"));
  }

  if (loading || !data) return <div className="max-w-6xl mx-auto space-y-5"><div className="skeleton h-9 w-64" /><div className="skeleton h-56 w-full rounded-3xl" /><div className="grid md:grid-cols-3 gap-4"><div className="skeleton h-32" /><div className="skeleton h-32" /><div className="skeleton h-32" /></div></div>;

  const { summary, schedule, pace } = data;
  const today = summary.today;
  const levels = [...new Set(schedule.map((d) => d.level))] as Cefr[];
  const finishDate = new Date(`${summary.projectedFinish}T00:00:00Z`).toLocaleDateString(pick("en-GB", "ar-EG"), { day: "numeric", month: "long", year: "numeric" });
  const overall = Math.round(((summary.currentDay - 1) / summary.totalDays) * 100);

  return <div className="space-y-7 pop max-w-6xl mx-auto min-w-0 overflow-x-clip">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 text-xs font-black tracking-[.16em] uppercase text-[var(--brand)]"><Sparkles size={14} /> {pick("YOUR 150-DAY ROUTE", "خطتك في ١٥٠ يومًا")}</div>
        <h1 className="text-3xl md:text-[2.4rem] font-black mt-2 tracking-tight">{pick("From A1 to C2 in five months.", "من A1 إلى C2 في خمسة شهور.")}</h1>
        <p className="muted text-sm mt-2 max-w-2xl leading-relaxed">{pick("One focused day at a time: a lesson when it's due, a daily conversation, and spaced retrieval review. 150 days, 90 lessons, six levels.", "يوم واحد مركّز في كل مرة: درس في موعده، ومحادثة يومية، ومراجعة متباعدة. ١٥٠ يومًا، ٩٠ درسًا، ستة مستويات.")}</p>
      </div>
      {!data.signedIn && <Link href="/login" className="btn btn-primary">{pick("Sign in", "تسجيل الدخول")}</Link>}
    </div>

    <section className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#241c5e] via-[#3730a3] to-[#5b21b6] text-white p-4 sm:p-6 md:p-9 shadow-[0_22px_60px_-38px_rgba(45,32,120,.9)]">
      <div aria-hidden className="absolute h-72 w-72 rounded-full bg-violet-400/20 blur-3xl -top-20 -end-12" />
      <div aria-hidden className="absolute h-52 w-52 rounded-full border border-white/10 -bottom-24 -start-10" />
      <div className="relative grid md:grid-cols-[1.1fr_.9fr] gap-5 sm:gap-7 items-center min-w-0">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-bold"><CalendarDays size={13} /> {pick("DAY", "اليوم")} {summary.currentDay} / {summary.totalDays}</div>
          <h2 className="text-3xl md:text-[2.6rem] font-black mt-5 leading-[1.1]">{pick("You're on the path.", "أنت على الطريق.")}</h2>
          <p className="text-sm text-violet-100/80 mt-3 max-w-md leading-relaxed">{pick(`Level ${today.level} · ${today.focusEn}`, `المستوى ${today.level} · ${today.focusAr}`)}</p>
          <div className="mt-6 flex items-center gap-4">
            <div className="flex-1 h-2.5 rounded-full bg-white/20 overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-orange-400 transition-all" style={{ width: `${overall}%` }} /></div>
            <span className="text-sm font-black">{overall}%</span>
          </div>
          <div className="flex flex-wrap gap-2 mt-5 text-[11px]">
            <span className="rounded-full bg-white/10 px-3 py-1.5 font-semibold">{summary.daysRemaining} {pick("days to C2", "يومًا حتى C2")}</span>
            <span className="rounded-full bg-white/10 px-3 py-1.5 font-semibold">🏁 {pick("Finish by", "الانتهاء بحلول")} {finishDate}</span>
            <span className={`rounded-full px-3 py-1.5 font-bold ${summary.onTrack ? "bg-emerald-400/20 text-emerald-100" : "bg-amber-400/20 text-amber-100"}`}>{summary.onTrack ? pick("✓ On track", "✓ على المسار") : pick("Catch-up suggested", "يُنصح بالتعويض")}</span>
          </div>
        </div>
        <div className="rounded-2xl bg-white/10 backdrop-blur border border-white/10 p-4 sm:p-5 min-w-0">
          <div className="text-[11px] font-black uppercase tracking-[.15em] text-violet-100/70">{pick("TODAY'S TASKS", "مهام اليوم")}</div>
          <div className="space-y-2.5 mt-4">
            {today.tasks.map((task, i) => <Link key={i} href={task.href} className="group flex items-center gap-3 rounded-xl bg-white/[.07] hover:bg-white/[.14] border border-white/10 p-3 transition">
              <span className="grid place-items-center w-9 h-9 rounded-xl bg-white/15 shrink-0">{taskIcon(task.type)}</span>
              <span className="flex-1 min-w-0"><span className="block text-sm font-bold truncate">{pick(task.titleEn, task.titleAr)}</span><span className="block text-[11px] text-violet-100/70">{task.type === "lesson" ? pick("New lesson", "درس جديد") : task.type === "conversation" ? pick("Daily conversation", "محادثة يومية") : task.type === "milestone" ? pick("Level checkpoint", "اختبار المستوى") : pick("Retrieval practice", "استرجاع نشط")} · {task.minutes} {pick("min", "د")}</span></span>
              <ArrowRight size={15} className="shrink-0 rtl:rotate-180 group-hover:translate-x-0.5 transition" />
            </Link>)}
          </div>
          <div className="mt-4 pt-4 border-t border-white/10 flex items-center justify-between text-[11px]"><span className="text-violet-100/75">{pick("Total today", "الإجمالي اليوم")}</span><span className="font-black">{today.minutes} {pick("min", "د")}</span></div>
        </div>
      </div>
    </section>

    <div className="grid md:grid-cols-3 gap-4">
      {summary.levelProgress.map((lp) => <div key={lp.level} className={`rounded-2xl border bg-gradient-to-br p-5 ${LEVEL_TINT[lp.level]}`}>
        <div className="flex items-center justify-between"><span className="text-xl font-black">{lp.level}</span><span className="text-xs font-bold muted">{lp.done}/{lp.lessons} {pick("lessons", "دروس")}</span></div>
        <div className="progress-track mt-3"><div className="progress-fill" style={{ width: `${lp.percent}%` }} /></div>
        <div className="flex items-center justify-between mt-2 text-[11px] muted"><span>{lp.days} {pick("days allocated", "يومًا مخصصًا")}</span><span className="font-bold">{lp.percent}%</span></div>
      </div>)}
    </div>

    <div className="grid lg:grid-cols-[1.15fr_.85fr] gap-4 min-w-0">
      <section className="card p-4 sm:p-6 min-w-0">
        <div className="flex items-center justify-between mb-1"><h2 className="font-black text-xl">{pick("Tune your pace", "اضبط سرعتك")}</h2>{saving && <LoaderCircle size={17} className="animate-spin muted" />}</div>
        <p className="text-sm muted leading-relaxed">{pick("The route stays 150 days; your daily minutes decide how much review and speaking you add around each lesson.", "المسار يبقى ١٥٠ يومًا؛ دقائقك اليومية تحدد كم المراجعة والمحادثة حول كل درس.")}</p>
        <div className="grid sm:grid-cols-3 gap-3 mt-5">
          {pace.map((p) => <button key={p.id} onClick={() => void update({ pace: p.id })} disabled={saving} className={`rounded-2xl border p-4 text-start transition ${summary.pace === p.id ? "border-[var(--brand)] bg-indigo-500/10" : "border-[var(--border)] hover:border-[var(--brand)]"}`}>
            <div className="flex items-center justify-between"><span className="font-black text-sm">{pick(p.en, p.ar)}</span>{summary.pace === p.id && <Flag size={15} className="text-[var(--brand)]" />}</div>
            <div className="text-2xl font-black mt-2">{p.minutes}<span className="text-xs muted font-bold ms-1">{pick("min/day", "دقيقة/يوم")}</span></div>
            <div className="text-[11px] muted mt-1 leading-relaxed">{pick(p.noteEn, p.noteAr)}</div>
          </button>)}
        </div>
        <div className="mt-5 pt-5 border-t border-[var(--border)] flex flex-wrap items-end gap-3">
          <label className="text-xs font-bold muted flex-1 min-w-0 w-full sm:w-auto sm:min-w-[190px]">{pick("Plan start date", "تاريخ بدء الخطة")}<input type="date" value={data.plan?.startDate ?? summary.startDate} onChange={(e) => void update({ startDate: e.target.value })} className="mt-1.5" /></label>
          <p className="text-[11px] muted max-w-xs leading-relaxed">{pick("Changing the date restarts the 150-day clock. Completed lessons stay completed.", "تغيير التاريخ يعيد ضبط عدّاد الـ150 يومًا. الدروس المكتملة تبقى مكتملة.")}</p>
        </div>
      </section>

      <section className="card p-4 sm:p-6 min-w-0">
        <h2 className="font-black text-xl">{pick("Why 150 days works", "لماذا ١٥٠ يومًا تنجح")}</h2>
        <div className="space-y-4 mt-5">
          {[
            [pick("Every level gets more time", "كل مستوى يأخذ وقتًا أكبر"), pick("A1 gets the fewest days, C2 the most — later grammar needs consolidation, not just exposure.", "A1 يأخذ أقل أيام، وC2 أكثرها — القواعد المتقدمة تحتاج ترسيخًا لا مجرد تعرّض.")],
            [pick("Speaking happens daily", "المحادثة تحدث يوميًا"), pick("One real situation every single day, offline, so production never waits for a new lesson.", "موقف حقيقي كل يوم، أوفلاين، فلا ينتظر الإنتاج درسًا جديدًا.")],
            [pick("Review is scheduled, not optional", "المراجعة مجدولة لا اختيارية"), pick("Retrieval practice returns weak items sooner and spaces mastered ones further apart.", "الاسترجاع النشط يعيد الكلمات الضعيفة أسرع ويباعد المتقنة.")],
            [pick("Checkpoints prove it", "نقاط تحقّق تُثبت التقدّم"), pick("Each level ends with a checkpoint so you know you earned the next one.", "كل مستوى ينتهي باختبار لتعرف أنك استحققت التالي.")],
          ].map(([title, body], i) => <div key={i} className="flex gap-3"><span className="grid place-items-center w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-600 shrink-0 text-xs font-black">{i + 1}</span><div><div className="font-bold text-sm">{title}</div><p className="text-xs muted leading-relaxed mt-1">{body}</p></div></div>)}
        </div>
      </section>
    </div>

    <section className="card p-4 sm:p-6 min-w-0">
      <h2 className="font-black text-xl">{pick("Full roadmap", "خارطة الطريق الكاملة")}</h2>
      <p className="text-sm muted mt-1">{pick("All 150 days, grouped by level. Tap a level to expand.", "كل الـ150 يومًا، مجمّعة حسب المستوى. اضغط على مستوى للتوسيع.")}</p>
      <div className="space-y-2 mt-5">
        {levels.map((lv) => {
          const days = schedule.filter((d) => d.level === lv);
          const first = days[0].day, last = days.at(-1)!.day;
          const lp = summary.levelProgress.find((x) => x.level === lv)!;
          const open = expanded === lv;
          const visible = days.filter((d) => d.day >= summary.currentDay).slice(0, open ? 40 : 6);
          return <div key={lv} className={`rounded-2xl border bg-gradient-to-br ${LEVEL_TINT[lv]}`}>
            <button onClick={() => setExpanded(open ? null : lv)} className="w-full flex items-center gap-3 p-4 text-start">
              <span className="text-lg font-black w-9">{lv}</span>
              <span className="flex-1 min-w-0"><span className="block font-bold text-sm">{pick(days[0].focusEn, days[0].focusAr)}</span><span className="block text-[11px] muted mt-0.5">{pick(`Days ${first}–${last} · ${days.length} days`, `الأيام ${first}–${last} · ${days.length} يومًا`)}</span></span>
              <span className="text-xs font-bold muted hidden sm:block">{lp.done}/{lp.lessons}</span>
              <div className="w-14 sm:w-20 shrink-0 progress-track"><div className="progress-fill" style={{ width: `${lp.percent}%` }} /></div>
              <ChevronDown size={17} className={`muted shrink-0 transition ${open ? "rotate-180" : ""}`} />
            </button>
            <div className="px-3 sm:px-4 pb-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {visible.map((d) => <div key={d.day} className={`rounded-xl border p-3 min-w-0 ${d.day === summary.currentDay ? "border-[var(--brand)] bg-[var(--surface)]" : "border-[var(--border)] bg-[var(--surface)]/60"}`}>
                <div className="flex items-center justify-between text-[11px] font-bold"><span>{pick("Day", "يوم")} {d.day}{d.isMilestone && " 🏁"}</span><span className="muted">{d.minutes}{pick("m", "د")}</span></div>
                <div className="mt-2 space-y-1">{d.tasks.map((t, i) => <div key={i} className="flex items-center gap-1.5 text-[11px] muted"><span className={t.type === "lesson" ? "text-[var(--brand)]" : t.type === "conversation" ? "text-emerald-600" : t.type === "milestone" ? "text-amber-600" : ""}>{taskIcon(t.type)}</span><span className="truncate">{pick(t.titleEn, t.titleAr)}</span></div>)}</div>
              </div>)}
              {!open && days.filter((d) => d.day >= summary.currentDay).length > 6 && <button onClick={() => setExpanded(lv)} className="rounded-xl border border-dashed border-[var(--border)] p-3 text-xs font-bold muted hover:text-[var(--brand)]">{pick("Show more days", "اعرض أيامًا أكثر")} →</button>}
            </div>
          </div>;
        })}
      </div>
    </section>

    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs muted leading-relaxed">
      {pick("The plan schedules your existing 90 lessons and 20 offline conversations across 150 days. It does not shorten the material or promise fluency on a fixed date — daily consistency is what moves the numbers.", "الخطة توزّع دروسك الـ90 ومحادثاتك الأوفلاين الـ20 على 150 يومًا. هي لا تختصر المحتوى ولا تعد بطلاقة في تاريخ محدد — الاستمرار اليومي هو ما يحرّك الأرقام.")}
    </div>
  </div>;
}
