"use client";

import Link from "next/link";
import { useState } from "react";
import { AuthForm } from "@/components/AuthActions";
import { OfflineWorkspace } from "@/components/OfflineWorkspace";
import { useApp } from "@/components/Providers";

export function LoginGate() {
  const { user, online } = useApp();
  const [offlineEntered, setOfflineEntered] = useState(false);

  if (offlineEntered || (!online && user)) {
    return <OfflineWorkspace />;
  }

  return (
    <main className="min-h-screen hero-gradient grid place-items-center p-5">
      <div className="w-full max-w-md">
        <div className="text-center mb-7">
          <Link href="/" className="inline-flex items-center gap-3 text-2xl font-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.jpg" alt="MARTINTO Logo" className="w-10 h-10 rounded-2xl object-cover shadow-md border border-[var(--border)]" />
            <span>MARTINTO<span className="text-[var(--accent)]">.</span></span>
          </Link>
        </div>
        <AuthForm mode="login" onOfflineSuccess={() => setOfflineEntered(true)} />
      </div>
    </main>
  );
}
