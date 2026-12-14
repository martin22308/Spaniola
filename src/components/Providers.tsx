"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getSavedCharacter, saveCharacterChoice, type CharacterId } from "@/lib/character";
import { flushOutbox, registerServiceWorker } from "@/lib/offline";

type User = {
  id: number;
  name: string;
  email: string;
  nativeLang: string;
  role: string;
  isGuest: boolean;
  avatar: string;
  xp: number;
  streak: number;
  goal?: string;
  targetLevel?: string;
};
type Toast = { id: number; text: string; tone: "ok" | "error" };

type AppContext = {
  user: User | null; setUser: (u: User | null) => void;
  theme: "light" | "dark"; toggleTheme: () => void;
  lang: "en" | "ar"; setLang: (l: "en" | "ar") => void;
  character: CharacterId | null; setCharacter: (c: CharacterId) => void;
  online: boolean; synced: number; syncNow: () => Promise<void>;
  toast: (text: string, tone?: "ok" | "error") => void;
  pick: (en: string, ar: string) => string;
};

const Ctx = createContext<AppContext | null>(null);

export function useApp() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useApp must be used inside Providers");
  return value;
}

const USER_CACHE_KEY = "martinto:user:v1";
const LAST_USER_KEY = "martinto:last-user:v1";

export function Providers({ children, initialUser }: { children: ReactNode; initialUser: User | null }) {
  const [user, setUserState] = useState<User | null>(initialUser);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [lang, setLangState] = useState<"en" | "ar">("en");
  const [character, setCharacterState] = useState<CharacterId | null>(null);
  const [online, setOnline] = useState(true);
  const [synced, setSynced] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);

  const setUser = useCallback((u: User | null) => {
    setUserState(u);
    if (typeof window === "undefined") return;
    try {
      if (u) {
        localStorage.setItem(USER_CACHE_KEY, JSON.stringify(u));
        localStorage.setItem(LAST_USER_KEY, JSON.stringify(u));
      } else {
        localStorage.removeItem(USER_CACHE_KEY);
      }
    } catch {
      // Ignore storage failures
    }
  }, []);

  useEffect(() => {
    if (initialUser) {
      try {
        localStorage.setItem(USER_CACHE_KEY, JSON.stringify(initialUser));
        localStorage.setItem(LAST_USER_KEY, JSON.stringify(initialUser));
      } catch {
        // Ignore storage failures
      }
    } else if (!navigator.onLine) {
      try {
        const cached = localStorage.getItem(USER_CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached) as User;
          if (parsed?.email) {
            void Promise.resolve().then(() => setUserState(parsed));
          }
        }
      } catch {
        // Ignore invalid cache
      }
    }
  }, [initialUser]);

  useEffect(() => {
    const savedTheme = localStorage.getItem("lingua-theme") as "light" | "dark" | null;
    const savedLang = localStorage.getItem("lingua-lang") as "en" | "ar" | null;
    const initial = savedTheme ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.dataset.theme = initial;
    const language: "en" | "ar" = savedLang ?? (initialUser?.nativeLang === "ar" ? "ar" : "en");
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    void Promise.resolve().then(() => {
      setCharacterState(getSavedCharacter());
      setTheme(initial);
      setLangState(language);
      setOnline(navigator.onLine);
    });
    registerServiceWorker();
    const w = window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        nativePromise?: (plugin: string, method: string, opts?: Record<string, unknown>) => Promise<unknown>;
        Plugins?: { StatusBar?: { setOverlaysWebView?: (opts: { overlay: boolean }) => Promise<void> } };
      };
    };
    if (w.Capacitor?.isNativePlatform?.()) {
      void w.Capacitor.Plugins?.StatusBar?.setOverlaysWebView?.({ overlay: false })?.catch(() => undefined);
      void w.Capacitor.nativePromise?.("StatusBar", "setOverlaysWebView", { overlay: false })?.catch(() => undefined);
    }
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [initialUser?.nativeLang]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const isAppRoute = window.location.pathname.startsWith("/app");
    if (!isAppRoute && !user) return;
    const timer = window.setTimeout(() => {
      if (isAppRoute) {
        void import("@/lib/offline-curriculum").then((m) => m.syncLessonsForOffline()).catch(() => undefined);
      }
      if (navigator.onLine && user) {
        if (isAppRoute) {
          const routesToWarm = [
            "/app",
            "/app/learn",
            "/app/speak",
            "/app/speak/offline",
            "/app/podcast",
            "/app/podcast/offline",
            "/app/lesson/offline",
            "/app/practice",
            "/app/plan",
            "/app/vocabulary",
            "/app/argentina",
            "/app/translate",
            "/app/conversation",
            "/app/settings",
          ];
          void Promise.allSettled(routesToWarm.map((r) => fetch(r, { credentials: "same-origin" })));
        }
        void Promise.all([
          import("@/lib/curriculum"),
          import("@/lib/conversations"),
          import("@/lib/podcast"),
          import("@/lib/speech"),
        ]).then(([cur, conv, pod, sp]) => {
          const queue: string[] = [cur.dailyWord.es, cur.dailyWord.phraseEs];
          for (const c of conv.conversations.slice(0, 15)) {
            const t = c.turns.find((x) => x.role === "tutor");
            if (t && t.role === "tutor" && t.es) queue.push(t.es);
          }
          for (const ep of pod.PODCAST_EPISODES) {
            if (ep.notesDialogue[0]?.es) queue.push(ep.notesDialogue[0].es);
          }
          for (const lesson of cur.allLessons.slice(0, 10)) {
            for (const d of lesson.content.dialogue) queue.push(d.es);
            for (const v of lesson.content.vocabulary) queue.push(v.es);
          }
          return sp.precacheAudioClips(queue.slice(0, 120), character ?? "girl");
        }).catch(() => undefined);
      }
    }, 1200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (!online || !user) return;
    flushOutbox(user.id).then((n) => setSynced((s) => s + n)).catch(() => undefined);
  }, [online, user]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => {
      const next = t === "light" ? "dark" : "light";
      document.documentElement.dataset.theme = next;
      localStorage.setItem("lingua-theme", next);
      return next;
    });
  }, []);

  const setLang = useCallback((l: "en" | "ar") => {
    setLangState(l);
    localStorage.setItem("lingua-lang", l);
    document.documentElement.lang = l;
    document.documentElement.dir = l === "ar" ? "rtl" : "ltr";
    document.cookie = `lingua_lang=${l}; path=/; max-age=31536000; samesite=lax`;
    fetch("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nativeLang: l }) }).catch(() => undefined);
  }, []);

  const setCharacter = useCallback((c: CharacterId) => {
    setCharacterState(c);
    saveCharacterChoice(c);
  }, []);

  const toast = useCallback((text: string, tone: "ok" | "error" = "ok") => {
    const id = Date.now();
    setToasts((all) => [...all, { id, text, tone }]);
    setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), 3800);
  }, []);

  useEffect(() => {
    const onMissingAudio = () => {
      toast(
        lang === "ar"
          ? "هذا المقطع غير محمّل بعد — اتصل بالنت ثوانٍ ليُحفظ تلقائياً أو حمّل الإسبانية في إعدادات الصوت بالهاتف"
          : "Audio clip not cached yet — connect briefly to cache it or install Spanish TTS in phone settings",
        "error",
      );
    };
    window.addEventListener("martinto:audio-offline-missing", onMissingAudio);
    return () => window.removeEventListener("martinto:audio-offline-missing", onMissingAudio);
  }, [lang, toast]);

  const syncNow = useCallback(async () => {
    if (!user) { toast(lang === "ar" ? "سجّل الدخول لمزامنة تغييراتك" : "Sign in to sync your changes", "error"); return; }
    if (!navigator.onLine) { toast(lang === "ar" ? "لا يوجد اتصال؛ سنحاول المزامنة عند عودته" : "Offline — we'll retry when connected", "error"); return; }
    try { const n = await flushOutbox(user.id); setSynced((s) => s + n); toast(n ? (lang === "ar" ? `تمت مزامنة ${n} من التغييرات` : `Synced ${n} offline change${n === 1 ? "" : "s"}`) : (lang === "ar" ? "لا توجد تغييرات تنتظر المزامنة" : "No changes pending sync")); }
    catch { toast(lang === "ar" ? "تعذرت المزامنة؛ سنحاول مجددًا" : "Sync failed — will retry when the connection returns", "error"); }
  }, [toast, user, lang]);

  return (
    <Ctx.Provider value={{ user, setUser, theme, toggleTheme, lang, setLang, character, setCharacter, online, synced, syncNow, toast, pick: (en, ar) => lang === "ar" ? ar : en }}>
      {children}
      <div className="fixed bottom-20 md:bottom-6 inset-x-0 z-[100] flex flex-col items-center gap-2 pointer-events-none px-4">
        {toasts.map((t) => (
          <div key={t.id} className={`toast pointer-events-auto rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-xl ${t.tone === "error" ? "bg-rose-600 text-white" : "bg-emerald-600 text-white"}`}>{t.text}</div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
