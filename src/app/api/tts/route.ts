import type { CharacterId } from "@/lib/character";
import {
  detectUnifiedTtsConfig,
  formatOrpheusInput,
  resolveElevenLabsVoiceId,
  resolveOrpheusVoice,
  type TtsEnginePreference,
} from "@/lib/orpheus";

export const dynamic = "force-dynamic";

export async function GET() {
  const cfg = detectUnifiedTtsConfig();
  return Response.json({
    configured: cfg.configured,
    activeProvider: cfg.activeProvider,
    providers: {
      orpheus: {
        configured: cfg.orpheus.configured,
        provider: cfg.orpheus.provider,
        model: cfg.orpheus.model,
        voices: { boy: cfg.orpheus.boyVoice, girl: cfg.orpheus.girlVoice },
      },
      elevenlabs: {
        configured: cfg.elevenLabs.configured,
        model: cfg.elevenLabs.model,
        voices: { boy: cfg.elevenLabs.boyVoiceId, girl: cfg.elevenLabs.girlVoiceId },
      },
    },
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    text?: unknown;
    gender?: unknown;
    preferredEngine?: unknown;
    voiceOverride?: unknown;
    speed?: unknown;
  };

  const pref: TtsEnginePreference =
    body.preferredEngine === "elevenlabs" ||
    body.preferredEngine === "orpheus" ||
    body.preferredEngine === "device"
      ? body.preferredEngine
      : "auto";

  const rawText = typeof body.text === "string" ? body.text : "";
  const input = formatOrpheusInput(rawText);
  if (!input) {
    return Response.json({ ok: false, error: "Text is required." }, { status: 400 });
  }

  const gender: CharacterId = body.gender === "boy" ? "boy" : "girl";
  const speed = typeof body.speed === "number" && body.speed >= 0.7 && body.speed <= 1.3 ? body.speed : 0.94;

  const cfg = detectUnifiedTtsConfig(process.env, pref);
  if (!cfg.configured || cfg.activeProvider === "none") {
    // Cloud-neural fallback (Google Translate TTS is strictly female Spanish; for boy, let device male voice handle it)
    if (gender === "girl") {
      try {
        const googleTtsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=es&client=tw-ob&q=${encodeURIComponent(input.slice(0, 180))}`;
        const gRes = await fetch(googleTtsUrl, {
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" },
          signal: AbortSignal.timeout(10000),
        });
        if (gRes.ok) {
          const audio = await gRes.arrayBuffer();
          if (audio.byteLength > 200) {
            return new Response(audio, {
              status: 200,
              headers: {
                "Content-Type": "audio/mpeg",
                "Cache-Control": "public, max-age=604800",
                "X-TTS-Provider": "cloud-neural",
                "X-TTS-Voice": "camila-es",
              },
            });
          }
        }
      } catch {
        // Fall through to 503 so device speech synthesis takes over
      }
    }

    return Response.json(
      {
        ok: false,
        configured: false,
        error: "No Orpheus or ElevenLabs TTS backend is configured yet.",
      },
      { status: 503 },
    );
  }

  try {
    if (cfg.activeProvider === "elevenlabs") {
      const voiceId =
        typeof body.voiceOverride === "string" && body.voiceOverride.trim()
          ? body.voiceOverride.trim()
          : resolveElevenLabsVoiceId(gender, cfg.elevenLabs);

      const elRes = await fetch(`${cfg.elevenLabs.endpoint}/${encodeURIComponent(voiceId)}`, {
        method: "POST",
        headers: {
          "xi-api-key": process.env.ELEVENLABS_API_KEY!,
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: JSON.stringify({
          text: input,
          model_id: cfg.elevenLabs.model,
          voice_settings: {
            stability: 0.48,
            similarity_boost: 0.78,
            style: 0.22,
            use_speaker_boost: true,
            speed,
          },
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (!elRes.ok) {
        return Response.json(
          { ok: false, configured: true, error: `ElevenLabs returned ${elRes.status}` },
          { status: 502 },
        );
      }

      const audio = await elRes.arrayBuffer();
      const ct = elRes.headers.get("content-type") || "audio/mpeg";
      return new Response(audio, {
        status: 200,
        headers: {
          "Content-Type": ct,
          "Cache-Control": "public, max-age=604800",
          "X-TTS-Provider": "elevenlabs",
          "X-TTS-Voice": voiceId,
        },
      });
    }

    // Orpheus providers (local Orpheus-FastAPI / Groq / Hugging Face)
    const orph = cfg.orpheus;
    const voice =
      typeof body.voiceOverride === "string" && body.voiceOverride.trim()
        ? body.voiceOverride.trim()
        : resolveOrpheusVoice(gender, orph);

    if (!orph.endpoint) {
      return Response.json({ ok: false, configured: false }, { status: 503 });
    }

    if (orph.provider === "huggingface") {
      const hfRes = await fetch(orph.endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.HF_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inputs: `${voice}: ${input}` }),
        signal: AbortSignal.timeout(20000),
      });
      if (!hfRes.ok) {
        return Response.json(
          { ok: false, configured: true, error: `Hugging Face Orpheus returned ${hfRes.status}` },
          { status: 502 },
        );
      }
      const buf = await hfRes.arrayBuffer();
      const ct = hfRes.headers.get("content-type") || "audio/wav";
      return new Response(buf, {
        status: 200,
        headers: {
          "Content-Type": ct,
          "Cache-Control": "public, max-age=604800",
          "X-TTS-Provider": "orpheus-huggingface",
          "X-TTS-Voice": voice,
        },
      });
    }

    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (orph.provider === "groq" && process.env.GROQ_API_KEY) {
      headers.Authorization = `Bearer ${process.env.GROQ_API_KEY}`;
    } else if (orph.provider === "local" && process.env.ORPHEUS_API_KEY) {
      headers.Authorization = `Bearer ${process.env.ORPHEUS_API_KEY}`;
    }

    const upstream = await fetch(orph.endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: orph.model,
        input,
        voice,
        response_format: "wav",
        speed,
      }),
      signal: AbortSignal.timeout(22000),
    });

    if (!upstream.ok) {
      return Response.json(
        { ok: false, configured: true, error: `Orpheus server returned ${upstream.status}` },
        { status: 502 },
      );
    }

    const audio = await upstream.arrayBuffer();
    const contentType = upstream.headers.get("content-type") || "audio/wav";
    return new Response(audio, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=604800",
        "X-TTS-Provider": `orpheus-${orph.provider}`,
        "X-TTS-Voice": voice,
      },
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        configured: true,
        error: err instanceof Error ? err.message : "Could not reach TTS endpoint",
      },
      { status: 502 },
    );
  }
}
