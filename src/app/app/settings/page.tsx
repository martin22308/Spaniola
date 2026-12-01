"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CharacterSelector } from "@/components/CharacterSelector";
import { MobileAppDownload } from "@/components/MobileAppDownload";
import { useApp } from "@/components/Providers";
import { cacheLesson, offline } from "@/lib/offline";
import { conversations } from "@/lib/conversations";
import { dailyWord } from "@/lib/curriculum";
import { PODCAST_EPISODES } from "@/lib/podcast";
import type { TtsEnginePreference } from "@/lib/orpheus";
import {
  fetchTtsStatus,
  getPreferredTtsEngine,
  precacheAudioClips,
  setPreferredTtsEngine,
  speakText,
  unlockSpeech,
  type TtsBackendStatus,
} from "@/lib/speech";

export default function SettingsPage() {
  const { user, setUser, theme, toggleTheme, lang, setLang, character, online, syncNow, pick, toast } = useApp();
  const router = useRouter();
  const [profile, setProfile] = useState({ name: "", goal: "conversation", targetLevel: "B2", nativeLang: "en" });
  const [downloads, setDownloads] = useState<{ id: string; title?: string; cachedAt: number }[]>([]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [downloadLevel, setDownloadLevel] = useState("A1");
  const [busy, setBusy] = useState(false);
  const [ttsStatus, setTtsStatus] = useState<TtsBackendStatus | null>(null);
  const [ttsEngine, setTtsEngine] = useState<TtsEnginePreference>("auto");

  useEffect(() => {
    void Promise.resolve().then(() => {
      const savedTarget = typeof window !== "undefined" ? localStorage.getItem("martinto:target-level") : null;
      const savedGoal = typeof window !== "undefined" ? localStorage.getItem("martinto:goal") : null;
      if (user) {
        setProfile({
          name: user.name ?? "",
          goal: user.goal || savedGoal || "conversation",
          targetLevel: user.targetLevel || savedTarget || "B2",
          nativeLang: user.nativeLang ?? "en",
        });
      } else {
        setProfile((prev) => ({
          ...prev,
          goal: savedGoal || prev.goal,
          targetLevel: savedTarget || prev.targetLevel,
        }));
      }
      setTtsEngine(getPreferredTtsEngine());
    });
    offline.all<{ id: string; titleEn?: string; cachedAt: number }>("lessons").then((rows) => setDownloads(rows.map((r) => ({ id: r.id, title: r.titleEn, cachedAt: r.cachedAt }))));
    void fetchTtsStatus(true).then(setTtsStatus);
  }, [user]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("martinto:target-level", profile.targetLevel);
        localStorage.setItem("martinto:goal", profile.goal);
        localStorage.setItem("martinto:name", profile.name);
      } catch {}
    }
    if (user) {
      const res = await fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile) });
      const data = await res.json(); setBusy(false);
      if (!res.ok) { toast(pick("Could not save", "تعذّر الحفظ"), "error"); return; }
      setUser(data.user);
      setProfile({
        name: data.user.name,
        goal: data.user.goal || profile.goal,
        targetLevel: data.user.targetLevel || profile.targetLevel,
        nativeLang: data.user.nativeLang,
      });
      setLang(profile.nativeLang === "ar" ? "ar" : "en");
      toast(pick("Preferences saved", "تم حفظ التفضيلات بنجاح"));
      router.refresh();
    } else {
      setBusy(false);
      setLang(profile.nativeLang === "ar" ? "ar" : "en");
      toast(pick("Preferences saved locally", "تم حفظ التفضيلات محلياً"));
    }
  }
  async function downloadAll() {
    setBusy(true);
    const res = await fetch("/api/lessons").then((r) => r.json());
    const selected = (res.lessons ?? []).filter((l: { cefr: string; published: boolean }) => l.published && (downloadLevel === "ALL" || l.cefr === downloadLevel));
    let n = 0;
    const audioQueue: string[] = [dailyWord.es, dailyWord.phraseEs];
    for (const c of conversations.slice(0, 10)) {
      const t = c.turns.find((x) => x.role === "tutor");
      if (t && t.role === "tutor" && t.es) audioQueue.push(t.es);
    }
    for (const ep of PODCAST_EPISODES) {
      if (ep.notesDialogue[0]?.es) audioQueue.push(ep.notesDialogue[0].es);
    }
    for (const l of selected) {
      try {
        const detail = await fetch(`/api/lessons/${l.id}`).then((r) => r.json());
        await cacheLesson(detail.lesson);
        n++;
        const content = detail.lesson?.content as {
          dialogue?: { es?: string }[];
          vocabulary?: { es?: string; exampleEs?: string }[];
          phrases?: { es?: string }[];
        } | undefined;
        for (const d of content?.dialogue ?? []) if (d.es) audioQueue.push(d.es);
        for (const v of content?.vocabulary ?? []) {
          if (v.es) audioQueue.push(v.es);
          if (v.exampleEs) audioQueue.push(v.exampleEs);
        }
        for (const p of content?.phrases ?? []) if (p.es) audioQueue.push(p.es);
      } catch { /* skip failed lesson */ }
    }
    const audioSaved = await precacheAudioClips(audioQueue.slice(0, 80), character ?? "girl").catch(() => 0);
    setDownloads((await offline.all<{ id: string; titleEn?: string; cachedAt: number }>("lessons")).map((r) => ({ id: r.id, title: r.titleEn, cachedAt: r.cachedAt })));
    setBusy(false);
    toast(
      pick(
        `${n} lessons and ${audioSaved} audio clips saved offline`,
        `تم تنزيل ${n} درساً و ${audioSaved} مقطعاً صوتياً للعمل بدون إنترنت`,
      ),
    );
  }
  async function logout() {
    await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) });
    setUser(null); router.push("/"); router.refresh();
  }

  return <div className="max-w-3xl space-y-6 pop">
    <div><p className="text-sm muted font-semibold">{pick("Make MARTINTO yours", "اجعل مارتينتو لك")}</p><h1 className="text-3xl md:text-4xl font-black mt-1">{pick("Settings", "الإعدادات")}</h1></div>

    <section className="card p-6 space-y-4">
      <CharacterSelector inline />
    </section>

    <MobileAppDownload />

    <section className="card p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-black text-lg">🎙️ {pick("Orpheus TTS + ElevenLabs Voice Engine", "محرك الأصوات: Orpheus TTS و ElevenLabs")}</h2>
          <p className="text-xs muted mt-0.5">
            {pick(
              "Synthesizes natural Argentine voices via Orpheus TTS or ElevenLabs when configured and caches audio for offline playback; otherwise runs device neural TTS.",
              "يدعم نطق الأصوات الأرجنتينية عبر نموذجي Orpheus TTS و ElevenLabs مع تخزين الصوت للعمل أوفلاين، ويعمل بصوت الجهاز الاحتياطي عند عدم الربط.",
            )}
          </p>
        </div>
        <span className={`chip ${ttsStatus?.configured ? "!bg-emerald-500/15 !text-emerald-600" : "!bg-amber-500/15 !text-amber-700 dark:!text-amber-300"}`}>
          {ttsStatus?.configured
            ? `✓ ${pick(`Active: ${ttsStatus.activeProvider}`, `مفعّل: ${ttsStatus.activeProvider}`)}`
            : pick("Standby · Device Fallback Active", "بانتظار الربط · صوت الجهاز نشط")}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {([
          ["auto", "Auto", "تلقائي"],
          ["orpheus", "Orpheus TTS", "Orpheus TTS"],
          ["elevenlabs", "ElevenLabs", "ElevenLabs"],
          ["device", "Device Voice", "صوت الجهاز"],
        ] as const).map(([id, en, ar]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTtsEngine(id);
              setPreferredTtsEngine(id);
              toast(pick(`Voice preference saved: ${en}`, `تم اختيار المحرك: ${ar}`));
            }}
            className={`btn btn-sm ${ttsEngine === id ? "btn-primary" : "btn-ghost"}`}
          >
            {pick(en, ar)}
          </button>
        ))}
      </div>

      <div className="grid sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl soft p-3 space-y-1">
          <div className="flex items-center justify-between font-bold">
            <span>Orpheus TTS</span>
            <span className={ttsStatus?.providers.orpheus.configured ? "text-emerald-600" : "muted"}>
              {ttsStatus?.providers.orpheus.configured ? `✓ ${ttsStatus.providers.orpheus.provider}` : pick("Not configured", "غير مهيأ")}
            </span>
          </div>
          <div className="muted">
            Mateo: <code>{ttsStatus?.providers.orpheus.voices.boy ?? "leo"}</code> · Camila: <code>{ttsStatus?.providers.orpheus.voices.girl ?? "tara"}</code>
          </div>
        </div>
        <div className="rounded-xl soft p-3 space-y-1">
          <div className="flex items-center justify-between font-bold">
            <span>ElevenLabs (Multilingual v2)</span>
            <span className={ttsStatus?.providers.elevenlabs.configured ? "text-emerald-600" : "muted"}>
              {ttsStatus?.providers.elevenlabs.configured ? "✓ Ready" : pick("Not configured", "غير مهيأ")}
            </span>
          </div>
          <div className="muted truncate" dir="ltr">
            Model: <code>{ttsStatus?.providers.elevenlabs.model ?? "eleven_multilingual_v2"}</code>
          </div>
        </div>
      </div>

      {!ttsStatus?.configured && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-3 text-xs space-y-1.5">
          <div className="font-bold">{pick("Configure either Orpheus TTS or ElevenLabs in .env:", "أضف مفتاح ElevenLabs أو خادم Orpheus في ملف .env:")}</div>
          <pre className="text-[11px] overflow-x-auto" dir="ltr">{`# Option 1: ElevenLabs (Cloud, instant)\nELEVENLABS_API_KEY=your_api_key_here\n\n# Option 2: Orpheus TTS (Local or Groq / HF)\nORPHEUS_API_URL=http://127.0.0.1:5005/v1/audio/speech\nORPHEUS_MODEL=orpheus-3b-spanish-ft`}</pre>
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          unlockSpeech();
          speakText("Che, qué bueno practicar español rioplatense juntos hoy.", {
            lang: "es-AR",
            rate: 0.92,
            gender: character ?? "girl",
          });
        }}
        className="btn btn-outline btn-sm"
      >
        🔊 {pick("Test Active Argentine Voice", "اختبار الصوت الأرجنتيني الحالي")}
      </button>
    </section>

    <section className="card p-6">
      <h2 className="font-black text-lg mb-1">{pick("Appearance & language", "المظهر واللغة")}</h2><p className="text-sm muted mb-5">{pick("Switch between Arabic RTL and English LTR instantly.", "بدّل بين العربية من اليمين لليسار والإنجليزية من اليسار لليمين فوراً.")}</p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-[var(--border)] p-4"><div className="text-sm font-bold mb-3">{pick("Theme", "المظهر")}</div><div className="flex gap-2"><button onClick={toggleTheme} className={`btn ${theme === "light" ? "btn-primary" : "btn-ghost"} btn-sm`}>☀ {pick("Light", "فاتح")}</button><button onClick={toggleTheme} className={`btn ${theme === "dark" ? "btn-primary" : "btn-ghost"} btn-sm`}>☾ {pick("Dark", "داكن")}</button></div></div>
        <div className="rounded-2xl border border-[var(--border)] p-4"><div className="text-sm font-bold mb-3">{pick("Interface language", "لغة الواجهة")}</div><div className="flex gap-2"><button onClick={() => setLang("en")} className={`btn ${lang === "en" ? "btn-primary" : "btn-ghost"} btn-sm`}>English</button><button onClick={() => setLang("ar")} className={`btn ${lang === "ar" ? "btn-primary" : "btn-ghost"} btn-sm`}>العربية</button></div></div>
      </div>
    </section>

    <form onSubmit={saveProfile} className="card p-6 space-y-4">
      <div><h2 className="font-black text-lg">{pick("Learning profile", "ملف التعلّم")}</h2><p className="text-sm muted">{user?.email ?? pick("Guest account", "حساب ضيف")}</p></div>
      <label className="block text-xs font-bold muted">{pick("Name", "الاسم")}<input className="mt-1" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></label>
      <div className="grid sm:grid-cols-2 gap-4">
        <label className="block text-xs font-bold muted">{pick("Native language", "اللغة الأم")}<select className="mt-1" value={profile.nativeLang} onChange={(e) => setProfile({ ...profile, nativeLang: e.target.value })}><option value="en">English</option><option value="ar">العربية</option></select></label>
        <label className="block text-xs font-bold muted">{pick("Learning goal", "هدف التعلّم")}<select className="mt-1" value={profile.goal} onChange={(e) => setProfile({ ...profile, goal: e.target.value })}><option value="conversation">{pick("Conversation", "المحادثة")}</option><option value="travel">{pick("Travel", "السفر")}</option><option value="work">{pick("Work", "العمل")}</option><option value="exam">{pick("Exams", "الامتحانات")}</option><option value="reading">{pick("Reading", "القراءة")}</option></select></label>
        <label className="block text-xs font-bold muted">{pick("Target level", "المستوى الهدف")}<select className="mt-1" value={profile.targetLevel} onChange={(e) => setProfile({ ...profile, targetLevel: e.target.value })}>{["A1", "A2", "B1", "B2", "C1", "C2"].map((l) => <option key={l} value={l}>{l}</option>)}</select></label>
      </div>
      <button className="btn btn-primary" disabled={busy}>{busy ? "…" : pick("Save changes", "حفظ التغييرات")}</button>
      {!user && <p className="text-xs muted">{pick("Create an account to save these preferences in the cloud.", "أنشئ حساباً لحفظ هذه التفضيلات في السحابة.")}</p>}
    </form>

    <section className="card p-6">
      <div className="flex flex-wrap items-center gap-3 justify-between mb-4"><div><h2 className="font-black text-lg">{pick("Offline content", "المحتوى بدون اتصال")}</h2><p className="text-sm muted">{downloads.length} {pick("lessons downloaded to this device", "درس محمّل على هذا الجهاز")}</p></div><div className="flex flex-wrap items-center gap-2"><select value={downloadLevel} onChange={(e) => setDownloadLevel(e.target.value)} className="!w-auto !py-1.5 !px-3 !text-xs"><option value="A1">A1</option><option value="A2">A2</option><option value="B1">B1</option><option value="B2">B2</option><option value="C1">C1</option><option value="C2">C2</option><option value="ALL">{pick("All A1–C2", "كل المستويات")}</option></select><button onClick={downloadAll} disabled={busy || !online} className="btn btn-ghost btn-sm">↓ {pick("Download", "تنزيل")}</button><button onClick={syncNow} className="btn btn-primary btn-sm">☁ {pick("Sync now", "زامن الآن")}</button></div></div>
      {downloads.length ? <div className="space-y-2">{downloads.map((d) => <div key={d.id} className="flex items-center justify-between rounded-xl soft px-3 py-2 text-sm"><span>{d.title ?? `Lesson #${d.id}`}</span><span className="text-xs muted">{new Date(d.cachedAt).toLocaleDateString()}</span></div>)}</div> : <div className="text-sm muted rounded-2xl border border-dashed border-[var(--border)] p-6 text-center">{pick("Nothing downloaded yet. Lessons you download are stored in IndexedDB.", "لم تنزّل شيئاً بعد. الدروس تُخزّن في IndexedDB.")}</div>}
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={() => setConfirmClear(true)} className="btn btn-ghost btn-sm !text-rose-500">{pick("Clear offline cache", "مسح الذاكرة المحلية")}</button>
      </div>
    </section>

    <section className="card p-6 flex flex-wrap items-center justify-between gap-4">
      <div><h2 className="font-black">{pick("Account", "الحساب")}</h2><p className="text-sm muted">{user ? `${user.name} · ${user.email}` : ""}</p></div>
      {user ? <button onClick={logout} className="btn btn-ghost">{pick("Sign out", "تسجيل الخروج")}</button> : <a href="/login" className="btn btn-primary">{pick("Sign in", "تسجيل الدخول")}</a>}
    </section>

    {confirmClear && <div className="fixed inset-0 z-[90] bg-black/50 grid place-items-center p-4" onClick={() => setConfirmClear(false)}>
      <div className="card p-6 max-w-sm pop" onClick={(e) => e.stopPropagation()}><h3 className="font-black text-lg">{pick("Clear offline data?", "مسح البيانات المحلية؟")}</h3><p className="text-sm muted mt-2">{pick("This removes downloaded lessons, cached translations and queued unsynced changes from this device.", "سيتم حذف الدروس المحمّلة والترجمات المخزّنة والتغييرات غير المتزامنة من هذا الجهاز.")}</p><div className="flex gap-2 mt-5"><button onClick={async () => { await Promise.all(["lessons", "translations", "vocabulary", "outbox"].map((s) => offline.clear(s as "lessons"))); setDownloads([]); setConfirmClear(false); toast(pick("Offline cache cleared", "تم مسح الذاكرة المحلية")); }} className="btn btn-accent">{pick("Clear", "مسح")}</button><button onClick={() => setConfirmClear(false)} className="btn btn-ghost">{pick("Cancel", "إلغاء")}</button></div></div>
    </div>}
  </div>;
}
