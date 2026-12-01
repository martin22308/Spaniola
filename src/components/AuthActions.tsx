"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/Providers";

export function AuthForm({ mode = "login" }: { mode?: "login" | "register" }) {
  const router = useRouter();
  const { setUser, toast, pick } = useApp();
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isLogin = mode === "login" || mode === "register";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!isLogin) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", email: form.email, password: form.password }),
      });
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
    } catch (err: any) {
      setBusy(false);
      setError(err?.message || "Connection error. Please try again.");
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
