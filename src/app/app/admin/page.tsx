"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/components/Providers";

type Entity = "overview" | "users" | "lessons" | "levels" | "units" | "vocabulary" | "translations" | "packages" | "ai";
const tabs: Entity[] = ["overview", "users", "lessons", "levels", "units", "vocabulary", "translations", "packages", "ai"];

export default function AdminPage() {
  const { pick, toast } = useApp();
  const [tab, setTab] = useState<Entity>("overview");
  const [data, setData] = useState<{ items?: Record<string, unknown>[]; stats?: Record<string, number>; configured?: boolean }>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<{ entity: string; id: number } | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});

  async function load() {
    const res = await fetch(`/api/admin?entity=${tab}`);
    if (res.status === 403) { setError(pick("Admin access required.", "صلاحية المدير مطلوبة.")); setLoading(false); return; }
    const json = await res.json(); setData(json); setError(""); setLoading(false);
  }
  useEffect(() => {
    let active = true;
    async function fetchTab() {
      const res = await fetch(`/api/admin?entity=${tab}`);
      if (!active) return;
      if (res.status === 403) { setError(pick("Admin access required.", "صلاحية المدير مطلوبة.")); setLoading(false); return; }
      const json = await res.json();
      if (!active) return;
      setData(json); setError(""); setLoading(false);
    }
    void fetchTab();
    return () => { active = false; };
  }, [tab, pick]);

  async function api(method: string, body: unknown) {
    const res = await fetch("/api/admin", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) { toast(pick("Action failed", "فشل الإجراء"), "error"); return false; }
    toast(pick("Saved", "تم الحفظ")); await load(); return true;
  }
  async function togglePublish(row: Record<string, unknown>) {
    const res = await fetch(`/api/lessons/${row.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ published: !row.published }) });
    if (res.ok) { toast(pick("Publishing updated", "تم تحديث النشر")); load(); } else toast(pick("Action failed", "فشل الإجراء"), "error");
  }
  async function create() {
    const ok = await api("POST", { entity: tab === "levels" ? "levels" : tab === "units" ? "units" : "users", values: form });
    if (ok) { setCreating(false); setForm({}); }
  }

  const items = data.items ?? [];
  const cell = (v: unknown) => v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v).slice(0, 60) : String(v).slice(0, 80);

  return <div className="space-y-6 pop">
    <div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm muted font-semibold">{pick("Content & people", "المحتوى والأشخاص")}</p><h1 className="text-3xl md:text-4xl font-black mt-1">{pick("Admin console", "لوحة الإدارة")}</h1></div><span className="chip">🔒 {pick("Role protected", "محمية بالصلاحية")}</span></div>
    {error ? <div className="card p-8 text-center"><div className="text-5xl mb-3">⛔</div><h2 className="font-black">{error}</h2><p className="text-sm muted mt-2">{pick("Sign in with admin@lingua.app / admin1234 to manage content.", "سجّل الدخول بـ admin@lingua.app / admin1234 لإدارة المحتوى.")}</p></div> : <>
      <div className="flex gap-2 overflow-x-auto pb-2">{tabs.map((t) => <button key={t} onClick={() => { setLoading(true); setTab(t); }} className={`shrink-0 rounded-xl px-4 py-2 text-xs font-bold ${tab === t ? "bg-[var(--brand)] text-white" : "card"}`}>{t}</button>)}</div>

      {loading ? <div className="skeleton h-64 rounded-2xl" /> : <>
        {tab === "overview" && <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {Object.entries(data.stats ?? {}).map(([k, v]) => <div key={k} className="card p-5"><div className="text-3xl font-black">{v}</div><div className="text-xs muted capitalize mt-1">{k}</div></div>)}
          <div className="card p-5 col-span-full"><h3 className="font-black mb-2">{pick("System status", "حالة النظام")}</h3><p className="text-sm muted">{pick("PostgreSQL persistence, signed session cookies, server-side validation and role-based admin access are active. Google/OpenAI keys live on the server only.", "قاعدة PostgreSQL وملفات الجلسة الموقّعة والتحقق من المدخلات والوصول الإداري المبني على الأدوار تعمل الآن. مفاتيح الذكاء الاصطناعي على الخادم فقط.")}</p></div>
        </div>}

        {tab === "ai" && <div className="card p-6"><h2 className="font-black text-lg mb-2">{pick("AI tutor configuration", "إعداد مدرب الذكاء الاصطناعي")}</h2><p className="text-sm muted">{data.configured ? pick("OPENAI_API_KEY is configured on the server. New conversations use the AI tutor.", "مفتاح OPENAI_API_KEY مهيأ على الخادم. المحادثات الجديدة تستخدم المدرب الذكي.") : pick("No server API key is configured. Conversations use the labelled built-in rule-based tutor — no AI calls are made.", "لا يوجد مفتاح API مهيأ. المحادثات تستخدم المدرب القائم على القواعد والمُعلَن بوضوح — لا توجد طلبات ذكاء اصطناعي.")}</p><div className="mt-4 space-y-2">{items.map((r) => <div key={String(r.id)} className="soft rounded-xl p-3 text-sm flex justify-between"><span>{String(r.key)}</span><button onClick={() => setConfirm({ entity: "ai", id: Number(r.id) })} className="text-rose-500">🗑</button></div>)}</div></div>}

        {tab !== "overview" && tab !== "ai" && <div>
          <div className="flex justify-between items-center mb-3"><h2 className="font-black capitalize">{tab} ({items.length})</h2>
            {["users", "levels", "units"].includes(tab) && <button onClick={() => setCreating(!creating)} className="btn btn-primary btn-sm">＋ {pick("Create", "إنشاء")}</button>}
          </div>
          {creating && <div className="card p-5 mb-4 grid sm:grid-cols-3 gap-3">
            {tab === "users" ? <><input placeholder="email" value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} /><input placeholder="name" value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} /><select value={form.role ?? "learner"} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="learner">learner</option><option value="admin">admin</option></select></> :
              tab === "levels" ? <><input placeholder="A3 / B3" value={form.id ?? ""} onChange={(e) => setForm({ ...form, id: e.target.value })} /><input placeholder="Title (EN)" value={form.titleEn ?? ""} onChange={(e) => setForm({ ...form, titleEn: e.target.value })} /><input placeholder="Title (AR)" value={form.titleAr ?? ""} onChange={(e) => setForm({ ...form, titleAr: e.target.value })} /></> :
                <><select value={form.levelId ?? "A1"} onChange={(e) => setForm({ ...form, levelId: e.target.value })}>{["A1", "A2", "B1", "B2", "C1", "C2"].map((l) => <option key={l}>{l}</option>)}</select><input placeholder="Unit title (EN)" value={form.titleEn ?? ""} onChange={(e) => setForm({ ...form, titleEn: e.target.value })} /><input placeholder="Unit title (AR)" value={form.titleAr ?? ""} onChange={(e) => setForm({ ...form, titleAr: e.target.value })} /></>}
            <div className="sm:col-span-3 flex gap-2"><button onClick={create} className="btn btn-primary btn-sm">{pick("Save", "حفظ")}</button><button onClick={() => setCreating(false)} className="btn btn-ghost btn-sm">{pick("Cancel", "إلغاء")}</button></div>
          </div>}
          {items.length === 0 ? <div className="card p-10 text-center muted">{pick("No records yet.", "لا توجد سجلات بعد.")}</div> : <div className="card overflow-hidden">
            <div className="overflow-x-auto"><table className="w-full text-xs">
              <thead className="soft"><tr>{Object.keys(items[0]).filter((k) => !["passwordHash", "content", "objectives", "messages", "value"].includes(k)).slice(0, 6).map((k) => <th key={k} className="text-start p-3 font-bold muted whitespace-nowrap">{k}</th>)}<th className="p-3" /></tr></thead>
              <tbody>{items.map((row) => <tr key={String(row.id)} className="border-t border-[var(--border)]">
                {Object.keys(items[0]).filter((k) => !["passwordHash", "content", "objectives", "messages", "value"].includes(k)).slice(0, 6).map((k) => <td key={k} className="p-3 max-w-[220px] truncate" dir={k.toLowerCase().includes("ar") ? "rtl" : "auto"}>{k === "published" ? String(row[k]) : cell(row[k])}</td>)}
                <td className="p-3 whitespace-nowrap">
                  {tab === "lessons" && <button onClick={() => togglePublish(row)} className="btn btn-ghost btn-sm !px-2">{row.published ? pick("Unpublish", "إلغاء النشر") : pick("Publish", "نشر")}</button>}
                  {tab === "users" && <select className="!w-auto !py-1 !px-2 !text-xs inline-block" value={String(row.role)} onChange={(e) => api("PATCH", { entity: "users", id: Number(row.id), patch: { role: e.target.value } })}><option value="learner">learner</option><option value="admin">admin</option></select>}
                  {tab === "levels" && <button onClick={() => api("PATCH", { entity: "levels", id: row.id as number, patch: { status: row.status === "published" ? "roadmap" : "published" } })} className="btn btn-ghost btn-sm !px-2">{pick("Toggle status", "تبديل الحالة")}</button>}
                  {["users", "vocabulary", "translations"].includes(tab) && <button onClick={() => setConfirm({ entity: tab, id: Number(row.id) })} className="btn btn-ghost btn-sm !px-2 text-rose-500">🗑</button>}
                </td>
              </tr>)}</tbody>
            </table></div>
          </div>}
        </div>}
      </>}
    </>}

    {confirm && <div className="fixed inset-0 z-[90] bg-black/50 grid place-items-center p-4" onClick={() => setConfirm(null)}>
      <div className="card p-6 max-w-sm pop" onClick={(e) => e.stopPropagation()}><h3 className="font-black text-lg">{pick("Delete this record?", "حذف هذا السجل؟")}</h3><p className="text-sm muted mt-2">{pick("This action cannot be undone.", "لا يمكن التراجع عن هذا الإجراء.")}</p><div className="flex gap-2 mt-5"><button onClick={async () => { await api("DELETE", { entity: confirm.entity, id: confirm.id }); setConfirm(null); }} className="btn btn-accent">{pick("Delete", "حذف")}</button><button onClick={() => setConfirm(null)} className="btn btn-ghost">{pick("Cancel", "إلغاء")}</button></div></div>
    </div>}
  </div>;
}
