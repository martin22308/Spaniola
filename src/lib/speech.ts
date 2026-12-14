import { getSavedCharacter, type CharacterId } from "@/lib/character";
import type { TtsEnginePreference } from "@/lib/orpheus";

export type SpeechTarget = "es-AR" | "es-ES" | "en-US" | "ar-SA";

export type VoiceStatus = {
  supported: boolean;
  hasRioplatense: boolean;
  hasNaturalVoice: boolean;
  activeLang: string | null;
  voiceName: string | null;
  characterGender: CharacterId;
  orpheusConfigured: boolean;
  elevenLabsConfigured: boolean;
  orpheusProvider: string;
};

export type TtsBackendStatus = {
  configured: boolean;
  activeProvider: string;
  providers: {
    orpheus: { configured: boolean; provider: string; model: string; voices: { boy: string; girl: string } };
    elevenlabs: { configured: boolean; model: string; voices: { boy: string; girl: string } };
  };
};

const TTS_CACHE = "martinto-tts-audio-v1";
const ENGINE_PREF_KEY = "martinto:tts-engine:v1";
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";
let unlocked = false;
let keepAliveTimer: number | null = null;
let sequenceToken = 0;
let sharedAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let cachedBackendStatus: TtsBackendStatus | null = null;
let statusPromise: Promise<TtsBackendStatus> | null = null;
const knownAudioCacheKeys = new Set<string>();

if (typeof window !== "undefined") {
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", () => {
        window.speechSynthesis.getVoices();
      });
    } catch {
      // Ignore synthesis warm-up failures
    }
  }
  if ("caches" in window) {
    window.caches
      .open(TTS_CACHE)
      .then((cache) => cache.keys())
      .then((reqs) => {
        for (const r of reqs) {
          knownAudioCacheKeys.add(new URL(r.url).pathname);
        }
      })
      .catch(() => undefined);
  }
  void fetchTtsStatus();
}

const MALE_VOICE_HINTS = [
  "pablo", "tomas", "tomás", "mateo", "diego", "alvaro", "álvaro", "raul", "raúl",
  "jorge", "juan", "carlos", "enrique", "emiliano", "gonzalo", "alonso", "arnau",
  "dario", "darío", "federico", "javier", "julio", "manuel", "mario", "miguel",
  "nestor", "néstor", "pelayo", "ramiro", "ricardo", "santiago", "saul", "saúl",
  "teo", "male", "man", "guy", "hombre", "varon", "varón", "chico", "niño",
  "masculine", "david", "mark", "george", "andrew", "hamed", "naayf", "tariq",
  "bassel", "hamdan",
];

const FEMALE_VOICE_HINTS = [
  "elena", "sabina", "helena", "laura", "camila", "sofia", "sofía", "monica", "mónica",
  "paulina", "paloma", "maria", "maría", "valeria", "catalina", "salome", "salomé",
  "dalia", "zariyah", "rana", "laila", "female", "woman", "mujer", "chica", "niña",
  "feminine", "zira", "elvira", "carlota", "margarita", "victoria", "paola", "karina",
  "belkys", "tania", "francisca", "abril", "lupe", "estrella", "irene", "mia", "mía",
  "zaira", "rosa", "conchita", "lucia", "lucía", "carmen", "penelope", "penélope",
  "alba", "jimena", "raquel", "ximena", "estados unidos", "united states",
  "samantha", "aria", "jenny",
];

export function isFemaleVoice(voice: SpeechSynthesisVoice | null): boolean {
  if (!voice) return false;
  const name = voice.name.toLowerCase();
  if (name === "google español") return false;
  return FEMALE_VOICE_HINTS.some((h) => name.includes(h));
}

export function isMaleVoice(voice: SpeechSynthesisVoice | null): boolean {
  if (!voice) return false;
  const name = voice.name.toLowerCase();
  if (name === "google español") return true;
  return MALE_VOICE_HINTS.some((h) => name.includes(h));
}

export function getPreferredTtsEngine(): TtsEnginePreference {
  if (typeof window === "undefined") return "auto";
  try {
    const val = window.localStorage.getItem(ENGINE_PREF_KEY);
    if (val === "auto" || val === "orpheus" || val === "elevenlabs" || val === "device") return val;
  } catch {
    // Ignore storage access failure
  }
  return "auto";
}

export function setPreferredTtsEngine(engine: TtsEnginePreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ENGINE_PREF_KEY, engine);
  } catch {
    // Ignore storage access failure
  }
}

function clearKeepAlive() {
  if (keepAliveTimer !== null && typeof window !== "undefined") {
    window.clearInterval(keepAliveTimer);
    keepAliveTimer = null;
  }
}

type CapacitorTtsPlugin = {
  speak: (options: {
    text: string;
    lang?: string;
    rate?: number;
    pitch?: number;
    volume?: number;
    category?: string;
  }) => Promise<void>;
  stop?: () => Promise<void>;
};

function getCapacitorTts(): CapacitorTtsPlugin | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      isPluginAvailable?: (name: string) => boolean;
      registerPlugin?: <T>(name: string) => T;
      nativePromise?: <T>(pluginName: string, methodName: string, options?: Record<string, unknown>) => Promise<T>;
      Plugins?: { TextToSpeech?: CapacitorTtsPlugin };
    };
  };
  const cap = w.Capacitor;
  if (!cap) return null;
  if (cap.Plugins?.TextToSpeech && typeof cap.Plugins.TextToSpeech.speak === "function") {
    return cap.Plugins.TextToSpeech;
  }
  if (typeof cap.registerPlugin === "function" && (!cap.isPluginAvailable || cap.isPluginAvailable("TextToSpeech"))) {
    return cap.registerPlugin<CapacitorTtsPlugin>("TextToSpeech");
  }
  if (typeof cap.nativePromise === "function" && (!cap.isPluginAvailable || cap.isPluginAvailable("TextToSpeech"))) {
    return {
      speak: (options) => cap.nativePromise!("TextToSpeech", "speak", options),
      stop: () => cap.nativePromise!("TextToSpeech", "stop", {}),
    };
  }
  return null;
}

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === "undefined") return null;
  if (!sharedAudio) {
    sharedAudio = new Audio();
  }
  return sharedAudio;
}

function primeSharedAudio(): void {
  const audio = getSharedAudio();
  if (!audio || unlocked) return;
  try {
    audio.src = SILENT_WAV_DATA_URI;
    audio.volume = 0;
    const p = audio.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        audio.pause();
        audio.volume = 1;
        unlocked = true;
      }).catch(() => {
        audio.volume = 1;
      });
    }
  } catch {
    audio.volume = 1;
  }
}

function stopHtmlAudio() {
  if (sharedAudio) {
    try {
      sharedAudio.onended = null;
      sharedAudio.onerror = null;
      sharedAudio.pause();
      sharedAudio.removeAttribute("src");
      sharedAudio.load();
    } catch {
      // Ignore cleanup error
    }
  }
  if (activeAudioUrl) {
    try {
      URL.revokeObjectURL(activeAudioUrl);
    } catch {
      // Ignore revoke error
    }
    activeAudioUrl = null;
  }
}

export async function fetchTtsStatus(force = false): Promise<TtsBackendStatus> {
  if (!force && cachedBackendStatus) return cachedBackendStatus;
  if (!force && statusPromise) return statusPromise;
  const fallback: TtsBackendStatus = {
    configured: false,
    activeProvider: "none",
    providers: {
      orpheus: { configured: false, provider: "none", model: "orpheus-3b-spanish-ft", voices: { boy: "leo", girl: "tara" } },
      elevenlabs: { configured: false, model: "eleven_multilingual_v2", voices: { boy: "ErXwobaYiN019PkySvjV", girl: "EXAVITQu4vr4xnSDxMaL" } },
    },
  };
  if (typeof window === "undefined") return fallback;

  statusPromise = fetch("/api/tts", { cache: "no-store" })
    .then(async (r) => {
      if (!r.ok) return fallback;
      const data = (await r.json()) as TtsBackendStatus;
      cachedBackendStatus = data;
      return data;
    })
    .catch(() => fallback)
    .finally(() => {
      statusPromise = null;
    });

  return statusPromise;
}

function neuralCacheKey(engine: TtsEnginePreference, gender: CharacterId, text: string): string {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 180);
  return `/__tts/${engine}/${gender}/${encodeURIComponent(clean)}`;
}

async function playAudioBlob(
  blob: Blob,
  token: number,
  rate: number,
  onEnd?: () => void,
  onError?: () => void,
): Promise<boolean> {
  if (token !== sequenceToken || typeof window === "undefined") return false;
  stopHtmlAudio();
  const audio = getSharedAudio();
  if (!audio) return false;
  const url = URL.createObjectURL(blob);
  audio.volume = 1;
  audio.src = url;
  audio.playbackRate = Math.min(1.35, Math.max(0.7, rate));
  activeAudioUrl = url;

  return new Promise<boolean>((resolve) => {
    audio.onended = () => {
      stopHtmlAudio();
      onEnd?.();
      resolve(true);
    };
    audio.onerror = () => {
      stopHtmlAudio();
      onError?.();
      resolve(false);
    };
    audio.play().catch(() => {
      stopHtmlAudio();
      resolve(false);
    });
  });
}

async function tryPlayNeuralTts(
  text: string,
  gender: CharacterId,
  rate: number,
  token: number,
  onEnd?: () => void,
  onError?: () => void,
  allowCloudFallback = false,
): Promise<boolean> {
  if (typeof window === "undefined") return false;
  const preferredEngine = getPreferredTtsEngine();
  if (preferredEngine === "device" && !allowCloudFallback) return false;

  const key = neuralCacheKey(preferredEngine, gender, text);
  const candidateKeys = [key, neuralCacheKey("auto", gender, text), neuralCacheKey("auto", "girl", text)];

  // 1. Offline-first Cache Storage lookup for previously generated / downloaded clips
  if ("caches" in window) {
    try {
      const cache = await window.caches.open(TTS_CACHE);
      for (const candidate of candidateKeys) {
        const cached = await cache.match(candidate);
        if (cached) {
          const blob = await cached.blob();
          if (blob.size > 200) {
            const ok = await playAudioBlob(blob, token, rate, onEnd, onError);
            if (ok) return true;
          }
        }
      }
    } catch {
      // Cache unavailable
    }
  }

  // 2. Online neural generation via /api/tts when configured (or cloud fallback when device has no voice)
  const status = await fetchTtsStatus();
  const engineReady =
    preferredEngine === "elevenlabs"
      ? status.providers.elevenlabs.configured
      : preferredEngine === "orpheus"
        ? status.providers.orpheus.configured
        : status.configured || allowCloudFallback;
  if (!engineReady || !navigator.onLine || token !== sequenceToken) return false;

  try {
    const res = await fetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, gender, preferredEngine, speed: rate }),
    });
    if (!res.ok || token !== sequenceToken) return false;
    const contentType = res.headers.get("content-type") || "audio/mpeg";
    if (!contentType.includes("audio") && !contentType.includes("octet-stream")) return false;
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 200 || token !== sequenceToken) return false;

    const blob = new Blob([buf], { type: contentType });
    if ("caches" in window) {
      try {
        const cache = await window.caches.open(TTS_CACHE);
        await cache.put(key, new Response(blob, { headers: { "Content-Type": contentType } }));
        knownAudioCacheKeys.add(key);
      } catch {
        // Ignore cache storage error
      }
    }
    return await playAudioBlob(blob, token, rate, onEnd, onError);
  } catch {
    return false;
  }
}

export async function getCachedAudioCount(): Promise<number> {
  if (typeof window === "undefined" || !("caches" in window)) return 0;
  try {
    const cache = await window.caches.open(TTS_CACHE);
    const keys = await cache.keys();
    return keys.length;
  } catch {
    return 0;
  }
}

export async function precacheAudioClips(
  texts: string[],
  gender?: CharacterId,
): Promise<number> {
  if (typeof window === "undefined" || !("caches" in window) || !navigator.onLine) return 0;
  const activeGender = gender ?? getSavedCharacter() ?? "girl";
  const unique = Array.from(
    new Set(
      texts
        .map((t) => t.replace(/\s+/g, " ").trim().slice(0, 180))
        .filter((t) => t.length >= 2),
    ),
  );
  if (!unique.length) return 0;

  let saved = 0;
  const cache = await window.caches.open(TTS_CACHE).catch(() => null);
  if (!cache) return 0;

  for (let i = 0; i < unique.length; i += 6) {
    const batch = unique.slice(i, i + 6);
    await Promise.allSettled(
      batch.map(async (text) => {
        const key = neuralCacheKey("auto", activeGender, text);
        const existing = await cache.match(key);
        if (existing) {
          knownAudioCacheKeys.add(key);
          saved++;
          return;
        }
        const res = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text, gender: activeGender, preferredEngine: "auto", speed: 0.92 }),
        });
        if (!res.ok) return;
        const ct = res.headers.get("content-type") || "audio/mpeg";
        if (!ct.includes("audio") && !ct.includes("octet-stream")) return;
        const buf = await res.arrayBuffer();
        if (buf.byteLength < 200) return;
        await cache.put(key, new Response(buf, { headers: { "Content-Type": ct } }));
        knownAudioCacheKeys.add(key);
        saved++;
      }),
    );
  }
  return saved;
}

export function unlockSpeech(): void {
  if (typeof window === "undefined") return;
  primeSharedAudio();
  if ("speechSynthesis" in window) {
    try {
      const synth = window.speechSynthesis;
      synth.getVoices();
      if (synth.paused) synth.resume();
    } catch {
      // Ignore restricted audio state
    }
  }
}

export function listVoices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return window.speechSynthesis.getVoices() ?? [];
}

function voiceQualityScore(
  voice: SpeechSynthesisVoice,
  target: SpeechTarget,
  preferRioplatense: boolean,
  gender: CharacterId,
): number {
  const lang = voice.lang.replace("_", "-").toLowerCase();
  const name = voice.name.toLowerCase();
  let score = 0;

  if (target.startsWith("es")) {
    if (preferRioplatense) {
      if (lang.startsWith("es-ar")) score += 60;
      else if (lang.startsWith("es-uy")) score += 52;
      else if (lang.startsWith("es-419") || lang.startsWith("es-mx")) score += 38;
      else if (lang.startsWith("es-es")) score += 28;
      else if (lang.startsWith("es")) score += 18;
      else return -Infinity;
    } else {
      if (lang.startsWith("es-es")) score += 50;
      else if (lang.startsWith("es-ar")) score += 35;
      else if (lang.startsWith("es")) score += 20;
      else return -Infinity;
    }
  } else {
    const base = target.split("-")[0].toLowerCase();
    if (lang === target.toLowerCase()) score += 50;
    else if (lang.startsWith(base)) score += 35;
    else return -Infinity;
  }

  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  if (isOffline) {
    if (voice.localService) score += 140;
    else score -= 220;
    if (name.includes("online")) score -= 220;
  } else {
    if (name.includes("natural") || name.includes("neural") || name.includes("online")) score += 45;
    if (name.includes("google")) score += 32;
    if (name.includes("enhanced") || name.includes("premium") || name.includes("siri")) score += 26;
    if (!voice.localService) score += 10;
  }

  const female = isFemaleVoice(voice);
  const male = isMaleVoice(voice);

  if (gender === "girl") {
    if (female) score += 220;
    if (male) score -= 650;
  } else {
    if (male) score += 220;
    if (female) score -= 650;
  }

  return score;
}

export function pickVoiceForLang(
  target: SpeechTarget,
  preferRioplatense = true,
  gender?: CharacterId,
): SpeechSynthesisVoice | null {
  const voices = listVoices();
  if (!voices.length) return null;
  const activeGender = gender ?? getSavedCharacter() ?? "girl";

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;
  for (const v of voices) {
    const s = voiceQualityScore(v, target, preferRioplatense, activeGender);
    if (s > bestScore) {
      bestScore = s;
      best = v;
    }
  }
  return best;
}

export function getSpanishVoiceStatus(preferRioplatense = true, gender?: CharacterId): VoiceStatus {
  const activeGender = gender ?? getSavedCharacter() ?? "girl";
  const st = cachedBackendStatus;
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return {
      supported: false,
      hasRioplatense: false,
      hasNaturalVoice: false,
      activeLang: null,
      voiceName: null,
      characterGender: activeGender,
      orpheusConfigured: Boolean(st?.providers.orpheus.configured),
      elevenLabsConfigured: Boolean(st?.providers.elevenlabs.configured),
      orpheusProvider: st?.providers.orpheus.provider ?? "none",
    };
  }
  const voices = listVoices();
  const hasRioplatense = voices.some((v) => {
    const l = v.lang.replace("_", "-").toLowerCase();
    return l.startsWith("es-ar") || l.startsWith("es-uy");
  });
  const selected = pickVoiceForLang("es-AR", preferRioplatense, activeGender);
  const nameLower = selected?.name.toLowerCase() ?? "";
  const hasNaturalVoice = Boolean(
    selected &&
      (nameLower.includes("natural") ||
        nameLower.includes("neural") ||
        nameLower.includes("google") ||
        nameLower.includes("enhanced") ||
        !selected.localService),
  );
  return {
    supported: true,
    hasRioplatense,
    hasNaturalVoice,
    activeLang: selected?.lang ?? null,
    voiceName: selected?.name ?? null,
    characterGender: activeGender,
    orpheusConfigured: Boolean(st?.providers.orpheus.configured),
    elevenLabsConfigured: Boolean(st?.providers.elevenlabs.configured),
    orpheusProvider: st?.providers.orpheus.provider ?? "none",
  };
}

export function stopSpeaking(): void {
  sequenceToken++;
  clearKeepAlive();
  stopHtmlAudio();
  const capTts = getCapacitorTts();
  if (capTts?.stop) {
    void capTts.stop().catch(() => undefined);
  }
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      const synth = window.speechSynthesis;
      if (synth.speaking || synth.pending) {
        synth.cancel();
      }
    } catch {
      // Ignore synthesis cancel failures
    }
  }
}

function chunkSpeechText(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 130) return [clean];
  const parts = clean.match(/[^.!?؟؛]+[.!?؟؛]*/g) ?? [clean];
  const merged: string[] = [];
  let buf = "";
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if ((buf + " " + trimmed).trim().length <= 140) {
      buf = (buf + " " + trimmed).trim();
    } else {
      if (buf) merged.push(buf);
      buf = trimmed;
    }
  }
  if (buf) merged.push(buf);
  return merged.length ? merged : [clean];
}

function notifyOfflineAudioUnavailable() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("martinto:audio-offline-missing"));
  }
}

function speakViaWebSpeech(
  text: string,
  token: number,
  options: {
    lang: SpeechTarget;
    rate: number;
    preferRioplatense: boolean;
    gender: CharacterId;
    onEnd?: () => void;
    onError?: () => void;
    onSynthesisUnavailable?: () => void;
  },
  wasActive: boolean,
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
    options.onEnd?.();
    return false;
  }
  const synth = window.speechSynthesis;
  const chunks = chunkSpeechText(text);

  const speakChunk = (idx: number) => {
    if (token !== sequenceToken) return;
    if (idx >= chunks.length) {
      clearKeepAlive();
      options.onEnd?.();
      return;
    }
    const chunkText = chunks[idx];
    const utterance = new SpeechSynthesisUtterance(chunkText);
    const voice = pickVoiceForLang(options.lang, options.preferRioplatense, options.gender);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = options.lang;
    }
    utterance.rate = options.rate;
    const isActuallyFemale = isFemaleVoice(voice);
    const isActuallyMale = isMaleVoice(voice);
    const computedPitch =
      options.gender === "boy"
        ? (isActuallyMale ? 0.92 : 0.85)
        : (isActuallyFemale ? 1.08 : 1.16);
    utterance.pitch = options.lang.startsWith("es") ? computedPitch : 1.0;

    let done = false;
    const finishChunk = (errCode?: string) => {
      if (done || token !== sequenceToken) return;
      done = true;
      window.clearTimeout(watchdog);
      if (errCode) {
        clearKeepAlive();
        if (errCode === "interrupted" || errCode === "canceled") return;
        if (options.onSynthesisUnavailable) {
          options.onSynthesisUnavailable();
          return;
        }
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          notifyOfflineAudioUnavailable();
        }
        options.onError?.();
        return;
      }
      if (idx + 1 < chunks.length) {
        window.setTimeout(() => speakChunk(idx + 1), 65);
      } else {
        clearKeepAlive();
        options.onEnd?.();
      }
    };

    const estimatedMs = Math.min(20000, Math.max(3000, Math.round((chunkText.length * 95) / (utterance.rate || 1)) + 1600));
    const watchdog = window.setTimeout(() => finishChunk(), estimatedMs);

    utterance.onend = () => finishChunk();
    utterance.onerror = (event) => finishChunk((event as SpeechSynthesisErrorEvent | undefined)?.error || "synthesis-failed");

    if (idx === 0) {
      keepAliveTimer = window.setInterval(() => {
        try {
          if (!synth.speaking) clearKeepAlive();
          else if (synth.paused) synth.resume();
        } catch {
          clearKeepAlive();
        }
      }, 4500);
    }

    try {
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    } catch {
      finishChunk("synthesis-failed");
    }
  };

  if (wasActive) {
    window.setTimeout(() => speakChunk(0), 80);
  } else {
    speakChunk(0);
  }
  return true;
}

export function speakText(
  text: string,
  options: {
    lang?: SpeechTarget;
    rate?: number;
    preferRioplatense?: boolean;
    gender?: CharacterId;
    onEnd?: () => void;
    onError?: () => void;
  } = {},
): boolean {
  if (typeof window === "undefined" || !text.trim()) {
    options.onEnd?.();
    return false;
  }
  const targetLang: SpeechTarget = options.lang ?? "es-AR";
  const preferRioplatense = options.preferRioplatense ?? true;
  const gender = options.gender ?? getSavedCharacter() ?? "girl";
  const rate = options.rate ?? 0.92;
  const synthSupported = "speechSynthesis" in window;
  const wasActive = synthSupported && (window.speechSynthesis.speaking || window.speechSynthesis.pending);

  stopSpeaking();
  primeSharedAudio();
  const token = ++sequenceToken;

  const preferredEngine = getPreferredTtsEngine();
  const hasCachedClip =
    knownAudioCacheKeys.has(neuralCacheKey(preferredEngine, gender, text)) ||
    knownAudioCacheKeys.has(neuralCacheKey("auto", gender, text)) ||
    knownAudioCacheKeys.has(neuralCacheKey("auto", "girl", text));
  const hasDedicatedNeural =
    preferredEngine === "orpheus"
      ? Boolean(cachedBackendStatus?.providers.orpheus.configured)
      : preferredEngine === "elevenlabs"
        ? Boolean(cachedBackendStatus?.providers.elevenlabs.configured)
        : Boolean(cachedBackendStatus?.configured);

  if (targetLang.startsWith("es") && (hasCachedClip || hasDedicatedNeural)) {
    void tryPlayNeuralTts(text, gender, rate, token, options.onEnd, options.onError).then((playedNeural) => {
      if (!playedNeural && token === sequenceToken) {
        speakViaWebSpeech(
          text,
          token,
          { lang: targetLang, rate, preferRioplatense, gender, onEnd: options.onEnd, onError: options.onError },
          false,
        );
      }
    });
    return true;
  }

  const wExpo = window as unknown as { __expoSpeak?: (text: string, lang: string, rate: number) => void };
  if (typeof wExpo.__expoSpeak === "function") {
    wExpo.__expoSpeak(text, targetLang, rate);
    return true;
  }

  const capTts = getCapacitorTts();
  if (capTts) {
    const pitch = targetLang.startsWith("es") ? (gender === "boy" ? 0.92 : 1.08) : 1.0;
    const langsToTry = targetLang.startsWith("es") ? [targetLang, "es-ES", "es-US"] : [targetLang];
    const tryNativeSpeak = async () => {
      for (const l of langsToTry) {
        if (token !== sequenceToken) return false;
        try {
          await capTts.speak({
            text,
            lang: l,
            rate,
            pitch,
            volume: 1.0,
            category: "ambient",
          });
          return true;
        } catch {
          // Try next Spanish locale fallback
        }
      }
      return false;
    };
    void tryNativeSpeak().then((ok) => {
      if (token !== sequenceToken) return;
      if (ok) {
        options.onEnd?.();
      } else if (synthSupported) {
        speakViaWebSpeech(
          text,
          token,
          { lang: targetLang, rate, preferRioplatense, gender, onEnd: options.onEnd, onError: options.onError },
          false,
        );
      } else {
        options.onError?.();
      }
    });
    return true;
  }

  const voices = synthSupported ? listVoices() : [];
  const matchedVoice = synthSupported ? pickVoiceForLang(targetLang, preferRioplatense, gender) : null;
  const definitelyMissingVoice = !synthSupported || (voices.length > 0 && !matchedVoice);

  if (targetLang.startsWith("es") && definitelyMissingVoice && preferredEngine !== "device") {
    void tryPlayNeuralTts(text, gender, rate, token, options.onEnd, options.onError, true).then((playedNeural) => {
      if (!playedNeural && token === sequenceToken && synthSupported) {
        speakViaWebSpeech(
          text,
          token,
          { lang: targetLang, rate, preferRioplatense, gender, onEnd: options.onEnd, onError: options.onError },
          false,
        );
      } else if (!playedNeural && token === sequenceToken) {
        options.onError?.();
      }
    });
    return true;
  }

  return speakViaWebSpeech(
    text,
    token,
    {
      lang: targetLang,
      rate,
      preferRioplatense,
      gender,
      onEnd: options.onEnd,
      onError: options.onError,
      onSynthesisUnavailable:
        targetLang.startsWith("es") && preferredEngine !== "device"
          ? () => {
              void tryPlayNeuralTts(text, gender, rate, token, options.onEnd, options.onError, true).then((ok) => {
                if (!ok && token === sequenceToken) options.onError?.();
              });
            }
          : undefined,
    },
    wasActive,
  );
}

export type RecognitionHandle = {
  stop: () => void;
};

type BrowserSpeechRec = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startSpanishRecognition(options: {
  lang?: string;
  onResult: (transcript: string) => void;
  onError?: () => void;
  onEnd?: () => void;
}): RecognitionHandle | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => BrowserSpeechRec;
    webkitSpeechRecognition?: new () => BrowserSpeechRec;
  };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;

  try {
    const rec = new Ctor();
    rec.lang = options.lang ?? "es-AR";
    rec.interimResults = false;
    rec.maxAlternatives = 2;
    rec.onresult = (event) => {
      const alt = event.results?.[0]?.[0]?.transcript?.trim();
      if (alt) options.onResult(alt);
    };
    rec.onerror = () => options.onError?.();
    rec.onend = () => options.onEnd?.();
    rec.start();
    return {
      stop: () => {
        try {
          rec.stop();
        } catch {
          // Ignore double-stop
        }
      },
    };
  } catch {
    options.onError?.();
    return null;
  }
}
