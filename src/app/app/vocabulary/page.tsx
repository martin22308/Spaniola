"use client";

import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/Providers";
import { scheduleReview } from "@/lib/learning";
import { offline, queueEvent } from "@/lib/offline";
import { speakText, unlockSpeech } from "@/lib/speech";

type Word = { id: number; spanish: string; arabic: string; english: string; partOfSpeech: string; cefr: string; exampleEs: string; exampleEn: string; notes: string; card: { id: number; dueAt: string; intervalDays: number; repetitions?: number; lapses: number } | null };
type Card = { card: { id: number; ease: number; intervalDays: number; repetitions: number; lapses: number }; word: Word };
const empty = { spanish: "", arabic: "", english: "", partOfSpeech: "noun", cefr: "A1", exampleEs: "", notes: "" };

export default function VocabularyPage() {
  const { pick, online, toast, user, character } = useApp();
  const [words, setWords] = useState<Word[]>([]);
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"list" | "review" | "add">("list");
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const cardsKey = `vocab-cards:${user?.id ?? "guest"}`;
    if (online && user) {
      try {
        const [wRes, cRes] = await Promise.all([fetch("/api/vocabulary"), fetch("/api/review")]);
        if (wRes.ok && cRes.ok) {
          const [w, c] = await Promise.all([wRes.json(), cRes.json()]);
          const list = (w.words ?? []) as Word[];
          const cardList = (c.cards ?? []) as Card[];
          setWords(list);
          setCards(cardList);
          for (const word of list) await offline.put("vocabulary", { ...word, id: String(word.id) }).catch(() => undefined);
          await offline.put("meta", { id: cardsKey, cards: cardList, cachedAt: Date.now() }).catch(() => undefined);
          setLoading(false);
          return;
        }
      } catch { /* fall back to offline store */ }
    }
    const localWords = await offline.all<Word>("vocabulary");
    const cachedCards = await offline.get<{ id: string; cards: Card[] }>("meta", cardsKey).catch(() => undefined);
    setWords(localWords.map((w) => ({ ...w, id: Number(w.id) })));
    if (cachedCards?.cards?.length) {
      setCards(cachedCards.cards);
    } else {
      const now = Date.now();
      const dueFromWords: Card[] = localWords
        .filter((w) => w.card && new Date(w.card.dueAt).getTime() <= now)
        .map((w) => ({
          card: { id: w.card!.id, ease: 2.5, intervalDays: w.card!.intervalDays, repetitions: w.card!.repetitions ?? 0, lapses: w.card!.lapses },
          word: { ...w, id: Number(w.id) },
        }));
      setCards(dueFromWords);
    }
    setLoading(false);
  }, [online, user]);
  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.spanish.trim()) return;
    if (!online || !user) {
      const localId = editing ?? Date.now();
      const record = { ...form, id: String(localId), exampleEn: "", card: { id: localId, dueAt: new Date().toISOString(), intervalDays: 0, repetitions: 0, lapses: 0 } };
      await offline.put("vocabulary", record);
      await queueEvent("vocabulary", String(localId), editing ? "update" : "create", form, user?.id);
      toast(pick("Saved on this device", "تم الحفظ على الجهاز"));
    } else {
      const res = await fetch(editing ? `/api/vocabulary/${editing}` : "/api/vocabulary", {
        method: editing ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
      });
      if (!res.ok) { toast(pick("Could not save", "تعذّر الحفظ"), "error"); return; }
      toast(pick(editing ? "Word updated" : "Word added", editing ? "تم تحديث الكلمة" : "تمت إضافة الكلمة"));
    }
    setForm(empty); setEditing(null); setTab("list"); load();
  }
  async function remove(id: number) {
    if (!online || !user) {
      await offline.delete("vocabulary", String(id));
      await queueEvent("vocabulary", String(id), "delete", {}, user?.id);
    } else {
      await fetch(`/api/vocabulary/${id}`, { method: "DELETE" });
      await offline.delete("vocabulary", String(id)).catch(() => undefined);
    }
    setConfirm(null); toast(pick("Word deleted", "تم حذف الكلمة")); load();
  }
  async function grade(g: number) {
    const item = cards[reviewIndex];
    if (!item) return;
    if (user && online) {
      await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cardId: item.card.id, grade: g }) });
    } else {
      const next = scheduleReview(item.card, g);
      const updatedCards = cards.filter((_, idx) => idx !== reviewIndex);
      await offline.put("meta", { id: `vocab-cards:${user?.id ?? "guest"}`, cards: updatedCards, cachedAt: Date.now() }).catch(() => undefined);
      await offline.put("vocabulary", {
        ...item.word,
        id: String(item.word.id),
        card: { id: item.card.id, dueAt: next.dueAt.toISOString(), intervalDays: next.intervalDays, repetitions: next.repetitions, lapses: next.lapses },
      }).catch(() => undefined);
      await queueEvent("review", String(item.card.id), "update", { grade: g }, user?.id);
    }
    setRevealed(false); setReviewIndex((i) => i + 1);
    if (reviewIndex + 1 >= cards.length) toast(pick("Review session complete!", "اكتملت جلسة المراجعة!"));
  }
  const speak = (text: string) => {
    unlockSpeech();
    speakText(text, { lang: "es-AR", rate: 0.92, gender: character ?? undefined });
  };
  const filtered = words.filter((w) => [w.spanish, w.arabic, w.english].some((v) => v.toLowerCase().includes(query.toLowerCase())));
  const current = cards[reviewIndex];

  return <div className="space-y-6 pop">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-sm muted font-semibold">{pick("Your personal word bank", "بنك الكلمات الشخصي")}</p><h1 className="text-3xl md:text-4xl font-black mt-1">{pick("Vocabulary & reviews", "المفردات والمراجعة")}</h1></div>
      <button onClick={() => { setTab("add"); setEditing(null); setForm(empty); }} className="btn btn-primary">＋ {pick("Add word", "أضف كلمة")}</button>
    </div>

    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {[[words.length, pick("saved words", "كلمة محفوظة"), "📚"], [cards.length, pick("due today", "مستحقة اليوم"), "🔔"], [words.filter((w) => (w.card?.repetitions ?? 0) > 2).length, pick("well known", "معروفة جيداً"), "🌱"]].map(([v, l, i]) => <div key={String(l)} className="card p-3 sm:p-4"><div className="text-xl sm:text-2xl">{i}</div><div className="text-xl sm:text-2xl font-black mt-1">{v}</div><div className="text-[11px] sm:text-xs muted">{l}</div></div>)}
    </div>

    <div className="flex gap-1 sm:gap-2 border-b border-[var(--border)] overflow-x-auto">
      {(["list", "review", "add"] as const).map((t) => <button key={t} onClick={() => setTab(t)} className={`px-4 py-3 text-sm font-bold border-b-2 -mb-px ${tab === t ? "border-[var(--brand)] text-[var(--brand)]" : "border-transparent muted"}`}>{t === "list" ? pick("All words", "كل الكلمات") : t === "review" ? `${pick("Flashcards", "البطاقات")} (${cards.length})` : pick("Add / edit", "إضافة / تعديل")}</button>)}
    </div>

    {loading && <div className="grid sm:grid-cols-2 gap-3">{[1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-28 rounded-2xl" />)}</div>}

    {!loading && tab === "list" && <div>
      <input className="mb-4" placeholder={pick("Search Spanish, Arabic or English…", "ابحث بالإسبانية أو العربية أو الإنجليزية…")} value={query} onChange={(e) => setQuery(e.target.value)} />
      {filtered.length === 0 ? <div className="card p-10 text-center"><div className="text-5xl mb-3">📭</div><h2 className="font-bold">{pick("No words yet", "لا توجد كلمات بعد")}</h2><p className="muted text-sm mt-1">{pick("Save words from any lesson, or add your own to start reviewing.", "احفظ كلمات من أي درس أو أضف كلماتك للبدء بالمراجعة.")}</p><button onClick={() => setTab("add")} className="btn btn-primary mt-4">{pick("Add your first word", "أضف أول كلمة")}</button></div> :
        <div className="grid sm:grid-cols-2 gap-3">{filtered.map((w) => <div key={w.id} className="card p-4">
          <div className="flex items-start gap-3">
            <button onClick={() => speak(w.spanish)} className="btn btn-ghost btn-sm !px-2">🔊</button>
            <div className="flex-1 min-w-0"><div className="flex items-center gap-2"><span className="font-black" dir="ltr">{w.spanish}</span><span className="chip">{w.cefr}</span></div><div className="text-sm muted mt-1">{w.arabic} · {w.english}</div><div className="text-xs muted mt-1 italic" dir="ltr">{w.exampleEs}</div><div className="text-xs muted mt-2">{w.notes}</div></div>
            <div className="flex flex-col gap-1"><button onClick={() => { setEditing(w.id); setForm({ spanish: w.spanish, arabic: w.arabic, english: w.english, partOfSpeech: w.partOfSpeech, cefr: w.cefr, exampleEs: w.exampleEs, notes: w.notes }); setTab("add"); }} className="btn btn-ghost btn-sm !px-2">✎</button><button onClick={() => setConfirm(w.id)} className="btn btn-ghost btn-sm !px-2 text-rose-500">🗑</button></div>
          </div>
          {w.card && <div className="text-[11px] muted mt-3 border-t border-[var(--border)] pt-2">{pick("Next review", "المراجعة القادمة")}: {new Date(w.card.dueAt).toLocaleDateString()} · {w.card.repetitions ?? 0} {pick("reps", "تكرار")}</div>}
        </div>)}</div>}
    </div>}

    {!loading && tab === "review" && <div>
      {!current ? <div className="card p-10 text-center"><div className="text-5xl mb-3">✨</div><h2 className="font-bold">{pick("All caught up!", "أنت على الموعد!")}</h2><p className="muted text-sm mt-1">{pick("No cards are due right now. Come back later or add new words.", "لا توجد بطاقات مستحقة الآن. عد لاحقاً أو أضف كلمات جديدة.")}</p><LinkToPath /></div> : <div className="max-w-xl mx-auto">
        <div className="flex justify-between text-xs muted mb-2"><span>{reviewIndex + 1} / {cards.length}</span><span>{pick("Tap to reveal the meaning", "اضغط لكشف المعنى")}</span></div>
        <button onClick={() => setRevealed(!revealed)} className="card w-full p-10 min-h-[260px] flex flex-col items-center justify-center hover:border-[var(--brand)] transition">
          <div className="chip mb-4">{current.word.cefr}</div>
          <div className="text-3xl md:text-4xl font-black" dir="ltr">{current.word.spanish}</div>
          {revealed ? <div className="mt-5 text-center pop"><div className="text-lg font-bold">{current.word.arabic}</div><div className="muted">{current.word.english}</div><div className="text-sm muted mt-3 italic" dir="ltr">{current.word.exampleEs}</div></div> : <div className="muted text-sm mt-8">{pick("What does it mean?", "ماذا تعني؟")}</div>}
        </button>
        {revealed && <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
          {[[1, "Again", "مرة أخرى"], [3, "Hard", "صعب"], [4, "Good", "جيد"], [5, "Easy", "سهل"]].map(([g, en, ar]) => <button key={String(g)} onClick={() => grade(Number(g))} className={`btn ${Number(g) < 3 ? "btn-ghost" : "btn-primary"} !px-2`}>{pick(String(en), String(ar))}</button>)}
        </div>}
        {!revealed && <button onClick={() => setRevealed(true)} className="btn btn-primary w-full mt-4">{pick("Show answer", "أظهر الإجابة")}</button>}
        <button onClick={() => speak(current.word.spanish)} className="btn btn-ghost w-full mt-2">🔊 {pick("Hear it again", "استمع مرة أخرى")}</button>
      </div>}
    </div>}

    {tab === "add" && <form onSubmit={save} className="card p-6 max-w-2xl space-y-3">
      <h2 className="font-black text-lg mb-2">{editing ? pick("Edit word", "تعديل الكلمة") : pick("New word", "كلمة جديدة")}</h2>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-xs font-bold muted">Español<input required value={form.spanish} onChange={(e) => setForm({ ...form, spanish: e.target.value })} dir="ltr" className="mt-1" /></label>
        <label className="text-xs font-bold muted">العربية<input value={form.arabic} onChange={(e) => setForm({ ...form, arabic: e.target.value })} className="mt-1" /></label>
        <label className="text-xs font-bold muted">English<input value={form.english} onChange={(e) => setForm({ ...form, english: e.target.value })} className="mt-1" /></label>
        <label className="text-xs font-bold muted">{pick("Part of speech", "نوع الكلمة")}<select value={form.partOfSpeech} onChange={(e) => setForm({ ...form, partOfSpeech: e.target.value })} className="mt-1"><option value="noun">{pick("noun", "اسم")}</option><option value="verb">{pick("verb", "فعل")}</option><option value="adjective">{pick("adjective", "صفة")}</option><option value="phrase">{pick("phrase", "عبارة")}</option></select></label>
        <label className="text-xs font-bold muted">CEFR<select value={form.cefr} onChange={(e) => setForm({ ...form, cefr: e.target.value })} className="mt-1">{["A1", "A2", "B1", "B2", "C1", "C2"].map((l) => <option key={l}>{l}</option>)}</select></label>
      </div>
      <label className="block text-xs font-bold muted">{pick("Example sentence", "جملة مثال")}<input value={form.exampleEs} onChange={(e) => setForm({ ...form, exampleEs: e.target.value })} dir="ltr" className="mt-1" /></label>
      <label className="block text-xs font-bold muted">{pick("Personal notes", "ملاحظات شخصية")}<textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="mt-1" rows={2} /></label>
      <div className="flex gap-2"><button className="btn btn-primary">{pick("Save word", "حفظ الكلمة")}</button><button type="button" onClick={() => { setTab("list"); setEditing(null); setForm(empty); }} className="btn btn-ghost">{pick("Cancel", "إلغاء")}</button></div>
    </form>}

    {confirm && <div className="fixed inset-0 z-[90] bg-black/50 grid place-items-center p-4" onClick={() => setConfirm(null)}>
      <div className="card p-6 max-w-sm pop" onClick={(e) => e.stopPropagation()}><h3 className="font-black text-lg">{pick("Delete this word?", "حذف هذه الكلمة؟")}</h3><p className="text-sm muted mt-2">{pick("This removes the word and its review schedule. This cannot be undone.", "سيتم حذف الكلمة وجدول مراجعتها ولا يمكن التراجع.")}</p><div className="flex gap-2 mt-5"><button onClick={() => remove(confirm)} className="btn btn-accent">{pick("Delete", "حذف")}</button><button onClick={() => setConfirm(null)} className="btn btn-ghost">{pick("Cancel", "إلغاء")}</button></div></div>
    </div>}
  </div>;
}

function LinkToPath() { const { pick } = useApp(); return <a href="/app/learn" className="btn btn-primary mt-4 inline-flex">{pick("Explore more lessons", "استكشف دروساً أخرى")} →</a>; }
