"use client";

import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/Providers";
import { scenarios } from "@/lib/curriculum";
import { offline } from "@/lib/offline";
import { speakText, unlockSpeech } from "@/lib/speech";
import { ruleReply, tutorOpening, type TutorMessage } from "@/lib/tutor";

type Message = TutorMessage;
type Conversation = { id: number; scenario: string; level: string; mode: string; title: string; messages: Message[] };

async function persistLocalChat(userId: number | undefined, conv: Conversation) {
  await offline.put("meta", { id: `chat:${userId ?? "guest"}:${conv.id}`, conversation: conv, cachedAt: Date.now() }).catch(() => undefined);
}

function buildOfflineConversation(scenarioId: string, level: string, lang: "en" | "ar"): Conversation {
  const scenario = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0];
  const initial = tutorOpening[scenario.id] ?? { es: "¡Hola! Empecemos.", ar: "مرحباً! لنبدأ.", en: "Hello! Let's start." };
  return {
    id: -Date.now(),
    scenario: scenario.id,
    level,
    mode: "rule-based-offline",
    title: lang === "ar" ? scenario.titleAr : scenario.titleEn,
    messages: [{ role: "tutor", text: initial.es, translation: lang === "ar" ? initial.ar : initial.en, at: new Date().toISOString() }],
  };
}

export default function ConversationPage() {
  const { pick, lang, online, toast, user } = useApp();
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [level, setLevel] = useState("A1");
  const [listening, setListening] = useState(false);
  const [showTranslations, setShowTranslations] = useState(true);
  const endRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<{ start: () => void; stop: () => void } | null>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [conversation?.messages.length, busy]);
  useEffect(() => {
    const SpeechRecognition = (window as unknown as { SpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void } }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => { lang: string; continuous: boolean; interimResults: boolean; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void; start: () => void; stop: () => void } }).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const r = new SpeechRecognition(); r.lang = "es-ES"; r.continuous = false; r.interimResults = false;
      r.onresult = (e) => { setText(e.results[0][0].transcript); setListening(false); };
      r.onend = () => setListening(false); r.onerror = () => setListening(false);
      recognitionRef.current = r;
    }
  }, []);

  async function saveLocalChat(conv: Conversation) {
    await persistLocalChat(user?.id, conv);
  }

  function createOfflineConversation(scenarioId: string): Conversation {
    return buildOfflineConversation(scenarioId, level, lang);
  }

  async function startScenario(id: string) {
    setBusy(true);
    if (online && user) {
      try {
        const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scenario: id, level }) });
        const data = await res.json();
        if (res.ok && data.conversation) {
          setBusy(false);
          setConversation(data.conversation);
          await saveLocalChat(data.conversation);
          return;
        }
      } catch { /* fall back to local offline tutor */ }
    }
    const localConv = createOfflineConversation(id);
    await saveLocalChat(localConv);
    setConversation(localConv);
    setBusy(false);
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!text.trim() || !conversation || busy) return;
    const message = text.trim(); setText(""); setBusy(true);
    if (online && user && conversation.id > 0) {
      try {
        const res = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: conversation.id, text: message }) });
        const data = await res.json();
        if (res.ok && data.conversation) {
          setBusy(false);
          setConversation(data.conversation);
          await saveLocalChat(data.conversation);
          return;
        }
      } catch { /* fall back to local offline tutor */ }
    }
    const nextHistory: Message[] = [...conversation.messages, { role: "learner", text: message, at: new Date().toISOString() }];
    const reply = ruleReply(conversation.scenario, message, conversation.level, nextHistory.length, lang);
    const updated: Conversation = {
      ...conversation,
      messages: [...nextHistory, { role: "tutor", ...reply, at: new Date().toISOString() }],
    };
    await saveLocalChat(updated);
    setConversation(updated);
    setBusy(false);
  }

  const speak = (value: string, langCode: "es" | "ar" | "en" = "es") => {
    unlockSpeech();
    const target = langCode === "ar" ? "ar-SA" : langCode === "es" ? "es-AR" : "en-US";
    if (!speakText(value, { lang: target, rate: 0.92 })) {
      toast(pick("Speech playback unavailable", "التشغيل الصوتي غير متاح"), "error");
    }
  };

  const voice = () => {
    if (!recognitionRef.current) { toast(pick("Speech recognition isn't supported in this browser. Type your message instead.", "التعرف الصوتي غير مدعوم في هذا المتصفح. اكتب رسالتك بدلاً من ذلك."), "error"); return; }
    if (listening) { recognitionRef.current.stop(); return; }
    setListening(true); recognitionRef.current.start();
  };

  return <div className="space-y-6 pop">
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm muted font-semibold">{pick("Practise out loud, safely", "تدرّب بصوت عالٍ بأمان")}</p>
        <h1 className="text-3xl md:text-4xl font-black mt-1">{pick("Conversation partner", "شريك المحادثة")}</h1>
        <button
          type="button"
          onClick={() => speak("¡Hola! ¿Cómo estás hoy? Practiquemos juntos.", "es")}
          className="inline-flex items-center gap-2 mt-2 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:opacity-85 transition"
        >
          🎧 {pick("Works with regular headphones & headset mics", "يعمل بالسماعة العادية وسماعات الرأس بميكروفون")}
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs muted font-bold cursor-pointer inline-flex items-center gap-1.5 me-2">
          <input type="checkbox" checked={showTranslations} onChange={(e) => setShowTranslations(e.target.checked)} className="!w-4 !h-4 accent-[var(--brand)]" />
          {pick("Show translation", "إظهار الترجمة")}
        </label>
        <span className="text-xs muted font-bold">{pick("Difficulty", "المستوى")}</span>
        <select value={level} onChange={(e) => setLevel(e.target.value)} className="!w-auto"><option>A1</option><option>A2</option><option>B1</option><option>B2</option><option>C1</option><option>C2</option></select>
      </div>
    </div>

    {!conversation && <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {scenarios.map((s) => <button key={s.id} disabled={busy} onClick={() => startScenario(s.id)} className="card p-5 text-start lesson-card">
        <div className="text-3xl mb-3">{s.icon}</div><div className="font-black">{pick(s.titleEn, s.titleAr)}</div>
        <p className="text-sm muted mt-2">{pick(s.promptEn, s.promptAr)}</p>
        <div className="text-xs text-[var(--brand)] font-bold mt-4">{pick("Start role-play", "ابدأ المحاكاة")} →</div>
      </button>)}
    </div>}
    {!online && <div className="card p-4 text-xs muted">{pick("Offline mode active: the built-in AVE rule-based tutor runs locally on your device.", "وضع بدون اتصال نشط: المدرب المدمج يعمل محلياً على جهازك.")}</div>}

    {conversation && <div className="grid lg:grid-cols-[1fr_280px] gap-5">
      <section className="card flex flex-col h-[min(70vh,680px)] overflow-hidden">
        <div className="border-b border-[var(--border)] p-4 flex items-center gap-3">
          <div className="stat-icon bg-indigo-500/10">{scenarios.find((s) => s.id === conversation.scenario)?.icon ?? "💬"}</div>
          <div className="flex-1 min-w-0">
            <div className="font-bold text-sm truncate">{conversation.title}</div>
            <div className="text-xs muted">{conversation.level} · {conversation.mode === "ai" ? "OpenAI tutor" : "Built-in practice tutor"}</div>
          </div>
          <button onClick={() => setConversation(null)} className="btn btn-ghost btn-sm">{pick("New chat", "محادثة جديدة")}</button>
        </div>
        <div className="flex-1 overflow-auto p-4 space-y-4 bg-[var(--surface-2)]/40">
          {conversation.messages.map((m, i) => <div key={i} className={`flex ${m.role === "learner" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl p-4 ${m.role === "learner" ? "bg-[#5145cd] text-white" : "card"}`}>
              <div className="text-[10px] uppercase font-bold opacity-60 mb-1">{m.role === "learner" ? pick("You", "أنت") : "MARTINTO tutor"}</div>
              <div className="text-sm leading-relaxed" dir="auto">{m.text}</div>
              
              {m.role === "tutor" && showTranslations && m.translation && (
                <div className="text-xs text-[var(--text)]/80 mt-2 p-2 rounded-lg bg-[var(--surface-2)]/80 border border-[var(--border)] leading-relaxed">
                  <span className="opacity-60 text-[10px] uppercase font-bold block mb-0.5">{pick("Translation:", "الترجمة:")}</span>
                  {m.translation}
                </div>
              )}

              {m.role === "tutor" && (
                <div className="flex flex-wrap items-center gap-2 mt-3 pt-2 border-t border-[var(--border)]/40">
                  <button onClick={() => speak(m.text, "es")} className="btn btn-ghost btn-sm !px-2.5 !py-1 text-xs" title="Listen in Spanish (Headphones supported)">
                    🔊 {pick("Spanish", "إسباني")}
                  </button>
                  {m.translation && (
                    <button onClick={() => speak(m.translation!, lang === "ar" ? "ar" : "en")} className="btn btn-ghost btn-sm !px-2.5 !py-1 text-xs text-emerald-600 dark:text-emerald-400" title="Listen to translation with headphones">
                      🎧 {pick("Translation", "الترجمة")}
                    </button>
                  )}
                </div>
              )}

              {(m.correction || m.tip) && m.role === "tutor" && <div className="mt-3 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 p-3 text-xs space-y-1">
                {m.correction && <div>✏️ <b>{pick("Correction", "تصحيح")}:</b> {m.correction}</div>}
                {m.tip && <div>💡 <b>{pick("Tip", "نصيحة")}:</b> {m.tip}</div>}
              </div>}
            </div>
          </div>)}
          {busy && <div className="flex gap-1">{["", "", ""].map((_, i) => <span key={i} className="w-2 h-2 rounded-full bg-[var(--brand)] animate-bounce" style={{ animationDelay: `${i * 120}ms` }} />)}</div>}
          <div ref={endRef} />
        </div>
        <form onSubmit={send} className="border-t border-[var(--border)] p-3 flex gap-2">
          <button type="button" onClick={voice} className={`btn btn-ghost btn-sm !px-3 ${listening ? "!bg-rose-500/20 !text-rose-500" : ""}`} title="Speak with microphone or headset">{listening ? "⏹" : "🎤"}</button>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={pick("Write or speak in Spanish…", "اكتب أو تحدّث بالإسبانية…")} dir="ltr" className="min-w-0 flex-1 !rounded-full" />
          <button className="btn btn-primary !rounded-full !px-5" disabled={!text.trim() || busy}>{pick("Send", "إرسال")}</button>
        </form>
      </section>
      <aside className="space-y-4">
        <div className="card p-5"><h3 className="font-black text-sm mb-3">{pick("Scenario goal", "هدف المحاكاة")}</h3><p className="text-sm muted">{pick(scenarios.find((s) => s.id === conversation.scenario)?.promptEn ?? "", scenarios.find((s) => s.id === conversation.scenario)?.promptAr ?? "")}</p></div>
        <div className="card p-5"><h3 className="font-black text-sm mb-3">{pick("Audio & Headphones", "الصوت والسماعة")}</h3><p className="text-xs muted leading-relaxed">{pick("You can use any standard headphones, earphones or headset with microphone. Listen to the tutor in Spanish or translation, and speak directly via your headset mic.", "يمكنك استخدام أي سماعة أذن عادية أو سماعة رأس مزودة بميكروفون. استمع للمحاور بالإسبانية أو بالترجمة، وتحدث مباشرة بميكروفون سماعتك.")}</p></div>
        <div className="card p-5"><h3 className="font-black text-sm mb-3">{pick("How feedback works", "كيف تعمل الملاحظات")}</h3><p className="text-xs muted leading-relaxed">{conversation.mode === "ai" ? pick("An AI model reviews each message and suggests more natural Spanish. Explanations follow your interface language.", "يقوم نموذج ذكي بمراجعة كل رسالة واقتراح إسبانية أكثر طبيعية. الشروحات بلغة واجهتك.") : pick("The built-in tutor uses pattern-based grammar checks and scenario responses. It does not use a generative AI model; no API key is configured.", "المدرب المدمج يستخدم فحصاً قائماً على الأنماط وردوداً للمواقف. لا يستخدم نموذج ذكاء اصطناعي توليدي؛ لا يوجد مفتاح API مهيأ.")}</p></div>
      </aside>
    </div>}
  </div>;
}
