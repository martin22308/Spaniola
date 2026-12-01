"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/Providers";

const OFFLINE_ACCOUNTS: Record<string, { hash: string; id: number; name: string; avatar: string }> = {
  "michael@spaniola.app": {
    hash: "ed69750053d78fc8175de9a3ae89e6993724793e23b1aaea995ba3fb33d4f220",
    id: -1,
    name: "Michael",
    avatar: "🦊",
  },
  "martina@spaniola.app": {
    hash: "6fb6036d271929b62ab3b0a37bfb0122e26151baac99664fdfd4076d7e2787b7",
    id: -2,
    name: "Martina",
    avatar: "🦋",
  },
};

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function verifyOfflineLogin(email: string, password: string) {
  const normalized = email.trim().toLowerCase();
  const account = OFFLINE_ACCOUNTS[normalized];
  if (!account || typeof crypto === "undefined" || !crypto.subtle) return null;
  const computed = await sha256Hex(`${normalized}:${password}`);
  if (computed !== account.hash) return null;

  try {
    const cached = localStorage.getItem("martinto:last-user:v1");
    if (cached) {
      const parsed = JSON.parse(cached) as {
        id: number; name: string; email: string; nativeLang: string; role: string; isGuest: boolean; avatar: string; xp: number; streak: number;
      };
      if (parsed?.email?.toLowerCase() === normalized) return parsed;
    }
  } catch {
    // Fall back to default offline profile
  }

  return {
    id: account.id,
    name: account.name,
    email: normalized,
    nativeLang: "ar",
    role: "learner",
    isGuest: false,
    avatar: account.avatar,
    xp: 0,
    streak: 0,
  };
}

export function AuthForm({
  mode = "login",
  onOfflineSuccess,
}: {
  mode?: "login" | "register";
  onOfflineSuccess?: () => void;
}) {
  const router = useRouter();
  const { setUser, toast, pick } = useApp();
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isLogin = mode === "login" || mode === "register";

  async function completeOfflineLogin() {
    const offlineUser = await verifyOfflineLogin(form.email, form.password);
    setBusy(false);
    if (!offlineUser) {
      setError(pick("Invalid email or password", "البريد الإلكتروني أو كلمة المرور غير صحيحة"));
      return;
    }
    setUser(offlineUser);
    toast(pick(`Signed in offline (${offlineUser.name})`, `تم تسجيل الدخول أوفلاين (${offlineUser.name})`));
    if (onOfflineSuccess) {
      onOfflineSuccess();
      return;
    }
    const hasCachedApp =
      typeof window !== "undefined" && "caches" in window
        ? Boolean(await window.caches.match("/app").catch(() => null))
        : false;
    const target = hasCachedApp ? "/app" : "/offline";
    if (typeof window !== "undefined") {
      window.location.assign(target);
      return;
    }
    router.push(target);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isLogin) return;
    setBusy(true);
    setError("");
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await completeOfflineLogin();
      return;
    }
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? window.setTimeout(() => controller.abort(), 3500) : null;
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", email: form.email, password: form.password }),
        signal: controller?.signal,
      });
      if (timer !== null) window.clearTimeout(timer);
      if (res.status >= 500) {
        await completeOfflineLogin();
        return;
      }
      const data = await res.json().catch(() => ({ error: `Server error (${res.status}). Check database connection.` }));
      setBusy(false);
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      setUser(data.user);
      toast(pick(`Welcome back, ${data.user?.name ?? ""}!`, `مرحباً بعودتك ${data.user?.name ?? ""}!`));
      router.push("/app");
      router.refresh();
    } catch {
      if (timer !== null) window.clearTimeout(timer);
      await completeOfflineLogin();
    }
  }

  return (
    <div className="card p-6 md:p-8 w-full max-w-md pop">
      <h1 className="text-2xl font-extrabold mb-1">{pick("Welcome back", "مرحباً بعودتك")}</h1>
      <p className="muted text-sm mb-6">{pick("Sign in to continue your Spanish journey.", "سجّل الدخول لمتابعة رحلة تعلّم الإسبانية.")}</p>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-xs font-bold muted mb-1">
          {pick("Email", "البريد الإلكتروني")}
          <input
            className="mt-1"
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="michael@spaniola.app"
            dir="ltr"
          />
        </label>
        <label className="block text-xs font-bold muted mb-1">
          {pick("Password", "كلمة المرور")}
          <input
            className="mt-1"
            required
            type="password"
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="••••••••"
          />
        </label>
        {error && <div className="text-sm text-rose-500 bg-rose-500/10 rounded-xl p-3">{error}</div>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy ? "…" : pick("Sign in", "تسجيل الدخول")}
        </button>
      </form>
    </div>
  );
}
