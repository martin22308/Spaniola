"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { OfflineWorkspace } from "@/components/OfflineWorkspace";
import { useApp } from "@/components/Providers";

export default function OfflineWorkspacePage() {
  const router = useRouter();
  const { user } = useApp();

  useEffect(() => {
    if (!user) {
      router.replace("/login");
    }
  }, [user, router]);

  if (!user) return null;
  return <OfflineWorkspace />;
}
