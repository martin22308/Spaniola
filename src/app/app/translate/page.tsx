"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/Providers";
import { offline, queueEvent } from "@/lib/offline";
import { translateOffline } from "@/lib/offline-dictionary";
import { speakText, unlockSpeech } from "@/lib/speech";

type HistoryItem = { id: number; sourceLang: string; targetLang: string; sourceText: string; translatedText: string; favorite: boolean; createdAt: string };
type Result = { translation: string; source: string; target: string; detected: boolean; provider: string; examples: string[] };

async function cacheTranslationOffline(id: string | number | undefined, sourceLang: string, targetLang: string, sourceText: string, translatedText: string) {
  await offline.put("translations", {
    id: String(id ?? Date.now()),
    sourceLang,
    targetLang,
    sourceText,
    translatedText,
    favorite: false,
    createdAt: new Date().toISOString(),
  }).catch(() => undefined);
}

const pairs = [
  { id: "ar-es", label: "العربية → Español", from: "ar", to: "es" },
  { id: "en-es", label: "English → Español", from: "en", to: "es" },
  { id: "es-ar", label: "Español → العربية", from: "es", to: "ar" },
  { id: "es-en", label: "Español → English", from: "es", to: "en" },
  { id: "auto-es", label: "Auto-detect → Español", from: "auto", to: "es" },
];

export default function TranslatePage() {
  const { pick, lang, online, toast, user, character } = useApp();
  const [pair, setPair] = useState(lang === "ar" ? "ar-es" : "en-es");
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<"translate" | "history" | "favorites">("translate");
  const selected = pairs.find((p) => p.id === pair) ?? pairs[0];

  useEffect(() => {
    void Promise.resolve().then(() => {
      setPair((prev) => {
        if (lang === "ar" && prev === "en-es") return "ar-es";
        if (lang === "en" && prev === "ar-es") return "en-es";
        return prev;
      });
    });
  }, [lang]);

  const quickPhrases =
    selected.from === "ar"
      ? ["أهلاً، كيف حالك؟", "أريد قهوة من فضلك", "أين محطة المترو؟", "كم السعر؟", "شكراً جزيلاً"]
      : selected.from === "es"
        ? ["¡Hola! ¿Cómo estás?", "Quiero un café, por favor", "¿Dónde está el metro?", "¿Cuánto cuesta?", "Muchas gracias"]
        : ["Hello, how are you?", "I want a coffee, please", "Where is the metro?", "How much does it cost?", "Thank you very much"];

  const loadHistory = useCallback(async () => {
    if (!online || !user) {
      const cached = await offline.all<HistoryItem>("translations");
      setHistory(cached.sort((a, b) => Number(b.id) - Number(a.id))); return;
    }
    try {
      const data = await fetch("/api/translate").then((r) => r.json());
      const rows = (data.history ?? []) as HistoryItem[];
      setHistory(rows);
      for (const h of rows) await offline.put("translations", { ...h, id: String(h.id) }).catch(() => undefined);
    } catch {
      const cached = await offline.all<HistoryItem>("translations");
      setHistory(cached.sort((a, b) => Number(b.id) - Number(a.id)));
    }
  }, [online, user]);

  useEffect(() => {
    void Promise.resolve().then(() => loadHistory());
  }, [loadHistory]);

  const translateLocal = useCallback(async (query: string) => {
    const cached = await offline.all<HistoryItem & { sourceText: string }>("translations");
    const hit = cached.find((c) => c.sourceText.toLowerCase() === query.trim().toLowerCase());
    if (hit) {
      setResult({ translation: hit.translatedText, source: hit.sourceLang, target: hit.targetLang, detected: false, provider: pick("Cached on this device", "محفوظ على الجهاز"), examples: [] });
      setError("");
      return true;
    }
    const dictHit = translateOffline(query, selected.from, selected.to);
    if (dictHit) {
      setResult(dictHit);
      setError("");
      await cacheTranslationOffline(undefined, dictHit.source, dictHit.target, query, dictHit.translation);
      return true;
    }
    return false;
  }, [pick, selected.from, selected.to]);

  const translate = useCallback(async () => {
    if (!text.trim()) return;
    if (!online || !user) {
      const ok = await translateLocal(text);
      if (!ok) {
        setError(pick("Not found in offline AVE dictionary (~1,100 entries) or saved history. Reconnect for full MyMemory translation.", "غير موجود في القاموس المدمج (أكثر من 1100 كلمة وعبارة) أو السجل المحفوظ. اتصل بالإنترنت للترجمة الشاملة."));
      }
      return;
    }
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, source: selected.from, target: selected.to }), signal: AbortSignal.timeout(4000) });
      const data = await res.json();
      setBusy(false);
      if (!res.ok) {
        if (await translateLocal(text)) return;
        setError(data.error);
        return;
      }
      setResult(data);
      await cacheTranslationOffline(data.id, data.source, data.target, text, data.translation);
      void loadHistory();
    } catch {
      setBusy(false);
      if (!(await translateLocal(text))) {
        setError(pick("Could not reach live translation; not found in offline dictionary.", "تعذّر الاتصال بالترجمة المباشرة؛ غير موجود في القاموس المدمج."));
      }
    }
  }, [loadHistory, online, pick, selected.from, selected.to, text, translateLocal, user]);

  useEffect(() => {
    if (text.trim().length < 2) return;
    const timer = setTimeout(() => { void translate(); }, online ? 900 : 250);
    return () => clearTimeout(timer);
  }, [text, pair, online, translate]);

  const speak = (value: string, langCode: string) => {
    unlockSpeech();
    const target = langCode === "ar" ? "ar-SA" : langCode === "es" ? "es-AR" : "en-US";
    if (!speakText(value, { lang: target, rate: 0.92, gender: character ?? undefined })) {
      toast(pick("Speech playback unavailable in this browser", "التشغيل الصوتي غير متاح في هذا المتصفح"), "error");
    }
  };
  const swap = () => {
    const reverse = pairs.find((p) => p.from === selected.to && p.to === selected.from && p.from !== "auto");
    if (reverse) { setPair(reverse.id); if (result) { setText(result.translation); setResult(null); } }
  };
  async function toggleFavorite(item: HistoryItem) {
    if (!online || !user) { await queueEvent("translation", String(item.id), "update", { ...item, favorite: !item.favorite }); toast(pick("Queued for sync", "مؤجل للمزامنة")); return; }
    await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "favorite", id: item.id }) });
    loadHistory();
  }
  async function remove(item: HistoryItem) {
    if (!online || !user) return;
    await fetch("/api/translate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id: item.id }) });
    await offline.delete("translations", String(item.id)); loadHistory();
  }
  async function saveAsWord() {
    if (!result) return;
    const isEsToAr = result.target === "ar" || result.target === "en";
    const payload = { spanish: isEsToAr ? text : result.translation, arabic: result.target === "ar" ? result.translation : "", english: result.target === "en" ? result.translation : "", cefr: "B1", notes: "Saved from translator" };
    if (!online || !user) {
      const localId = String(Date.now());
      await offline.put("vocabulary", { ...payload, id: localId, partOfSpeech: "phrase", exampleEs: "", exampleEn: "", card: null });
      await queueEvent("vocabulary", localId, "create", payload, user?.id);
      toast(pick("Saved on this device — will sync when online", "تم الحفظ على الجهاز — سيزامن عند الاتصال"));
      return;
    }
    await fetch("/api/vocabulary", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    toast(pick("Saved to vocabulary", "تم الحفظ في المفردات"));
  }

  const shown = tab === "favorites" ? history.filter((h) => h.favorite) : history;

  return <div className="space-y-6 pop">
    <div><p className="text-sm muted font-semibold">{pick("Words across languages", "كلمات بين اللغات")}</p><h1 className="text-3xl md:text-4xl font-black mt-1">{pick("Instant translator", "المترجم الفوري")}</h1><p className="muted text-sm mt-2">{pick("Arabic ↔ Spanish · English ↔ Spanish. Translations are generated by MyMemory through our secure backend.", "العربية ↔ الإسبانية · الإنجليزية ↔ الإسبانية. الترجمة عبر خدمة MyMemory من خلال خادمنا الآمن.")}</p></div>

    {!online && <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 text-sm">{pick("Offline mode: uses your saved history and the built-in AVE dictionary (~1,100 words & phrases).", "وضع بدون اتصال: يستخدم سجلّك المحفوظ والقاموس المدمج لمنهج AVE (أكثر من 1100 كلمة وعبارة).")}</div>}

    <div className="flex gap-2 border-b border-[var(--border)] overflow-x-auto">
      {(["translate", "history", "favorites"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`shrink-0 px-4 py-3 text-sm font-bold border-b-2 -mb-px ${tab === t ? "border-[var(--brand)] text-[var(--brand)]" : "border-transparent muted"}`}>{t === "translate" ? pick("Translate", "ترجمة") : t === "history" ? pick("History", "السجل") : pick("Favorites", "المفضلة")}</button>)}
    </div>

    {tab === "translate" && <>
      <div className="card p-4 sm:p-5 md:p-7">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-4">
          <select value={pair} onChange={(e) => { setPair(e.target.value); setResult(null); }} className="w-full sm:!w-auto sm:min-w-56 font-bold">{pairs.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          <button onClick={swap} className="btn btn-ghost btn-sm">⇄ {pick("Swap", "تبديل")}</button>
          <span className={`chip ms-auto ${online ? "!bg-emerald-500/12 !text-emerald-600 dark:!text-emerald-300" : "!bg-amber-500/15 !text-amber-700 dark:!text-amber-300"}`}>
            {online ? "☁ " + pick("Live + Offline Ready", "مباشر + يعمل أوفلاين") : "⚠ " + pick("Offline Dictionary", "القاموس المدمج")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 mb-5">
          <span className="text-[11px] font-bold muted me-1">{pick("Quick try:", "جرّب بسرعة:")}</span>
          {quickPhrases.map((phrase) => (
            <button
              key={phrase}
              type="button"
              onClick={() => { setText(phrase); setResult(null); }}
              className="chip hover:border-[var(--brand)] hover:text-[var(--brand)] transition cursor-pointer"
            >
              {phrase}
            </button>
          ))}
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <div><div className="flex justify-between text-xs font-bold muted mb-2"><span>{selected.from === "auto" ? pick("Auto-detect", "كشف تلقائي") : selected.from.toUpperCase()}</span><span>{text.length}/500</span></div>
            <textarea rows={7} maxLength={500} value={text} onChange={(e) => { setText(e.target.value); setResult(null); }} placeholder={pick("Type or paste text here…", "اكتب أو الصق النص هنا…")} className="!rounded-2xl resize-none" /><div className="flex justify-between mt-2"><button onClick={() => speak(text, selected.from === "auto" ? "es" : selected.from)} className="btn btn-ghost btn-sm">🔊</button><button onClick={() => { setText(""); setResult(null); }} className="btn btn-ghost btn-sm">{pick("Clear", "مسح")}</button></div>
          </div>
          <div><div className="flex justify-between text-xs font-bold muted mb-2"><span>{selected.to.toUpperCase()}</span><span>{result?.provider ?? ""}</span></div>
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-4 min-h-[172px]">
              {busy ? <div className="space-y-2">{[1, 2, 3].map((i) => <div key={i} className="skeleton h-4 w-full" />)}</div> : result ? <div className="pop">
                {result.detected && <div className="chip mb-3 !bg-amber-500/10 !text-amber-600">{pick("Detected", "تم الكشف")}: {result.source.toUpperCase()} · {pick("heuristic", "تخميني")}</div>}
                <div className="text-xl font-bold leading-relaxed" dir={result.target === "ar" ? "rtl" : "ltr"}>{result.translation}</div>
                {!!result.examples.length && <div className="mt-4 border-t border-[var(--border)] pt-3"><div className="text-xs muted mb-1">{pick("Examples", "أمثلة")}</div>{result.examples.map((e) => <div key={e} className="text-sm muted" dir="ltr">{e}</div>)}</div>}
              </div> : <div className="muted text-sm">{pick("Your translation will appear here.", "ستظهر الترجمة هنا.")}</div>}
            </div>
            <div className="flex gap-2 mt-2 flex-wrap">
              <button onClick={translate} disabled={!text || busy} className="btn btn-primary btn-sm">{busy ? "…" : pick("Translate", "ترجم")}</button>
              <button disabled={!result} onClick={() => { if (result) speak(result.translation, result.target); }} className="btn btn-ghost btn-sm">🔊 {pick("Listen", "استمع")}</button>
              <button disabled={!result} onClick={() => { if (result) navigator.clipboard.writeText(result.translation).then(() => toast(pick("Copied", "تم النسخ"))); }} className="btn btn-ghost btn-sm">⧉ {pick("Copy", "نسخ")}</button>
              <button disabled={!result} onClick={saveAsWord} className="btn btn-ghost btn-sm">＋ {pick("Save word", "حفظ الكلمة")}</button>
            </div>
          </div>
        </div>
        {error && <div className="mt-4 rounded-xl bg-rose-500/10 text-rose-500 p-3 text-sm">{error}</div>}
      </div>
      <p className="text-xs muted">ℹ️ {pick("Offline mode searches your saved history and the built-in AVE Global bilingual dictionary (~1,100 words & phrases). Reconnect for full MyMemory translation.", "وضع الأوفلاين يبحث في سجلّك والقاموس الثنائي المدمج لمنهج AVE Global (أكثر من 1100 كلمة وعبارة). اتصل بالإنترنت للترجمة الحرة عبر MyMemory.")}</p>
    </>}

    {tab !== "translate" && <div className="space-y-3">
      {shown.length === 0 ? <div className="card p-10 text-center"><div className="text-5xl mb-3">🕘</div><h2 className="font-bold">{pick("Nothing here yet", "لا يوجد شيء هنا بعد")}</h2><p className="muted text-sm mt-1">{pick("Translations you make will be saved here and cached on this device.", "ستُحفظ ترجماتك هنا وتُخزّن على الجهاز.")}</p></div> : shown.map((h) => <div key={h.id} className="card p-4 flex items-start gap-3">
        <div className="flex-1"><div className="flex gap-2 text-[10px] font-bold muted"><span>{h.sourceLang.toUpperCase()}</span><span>→</span><span>{h.targetLang.toUpperCase()}</span><span className="ms-auto">{new Date(h.createdAt).toLocaleString()}</span></div><div className="font-bold mt-2">{h.sourceText}</div><div className="text-[var(--brand)] font-semibold mt-1" dir={h.targetLang === "ar" ? "rtl" : "ltr"}>{h.translatedText}</div></div>
        <div className="flex flex-col gap-1"><button onClick={() => toggleFavorite(h)} className="btn btn-ghost btn-sm !px-2">{h.favorite ? "★" : "☆"}</button><button onClick={() => { navigator.clipboard.writeText(h.translatedText); toast(pick("Copied", "تم النسخ")); }} className="btn btn-ghost btn-sm !px-2">⧉</button><button onClick={() => remove(h)} className="btn btn-ghost btn-sm !px-2 text-rose-500">🗑</button></div>
      </div>)}
    </div>}
  </div>;
}
