"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import {
  BookOpen,
  Bot,
  CalendarRange,
  Cloud,
  CloudOff,
  Compass,
  Flame,
  Languages,
  LayoutDashboard,
  LogOut,
  MapPinned,
  Menu,
  Mic,
  Moon,
  Radio,
  Settings,
  Shield,
  Sparkles,
  Sun,
} from "lucide-react";
import { CharacterSelector } from "@/components/CharacterSelector";
import { useApp } from "@/components/Providers";
import { ARGENTINE_CHARACTERS } from "@/lib/character";

type NavItem = {
  href: string;
  Icon: ComponentType<{ size?: number; className?: string }>;
  en: string;
  ar: string;
  tint: string;
};

const nav: NavItem[] = [
  { href: "/app", Icon: LayoutDashboard, en: "Dashboard", ar: "لوحة التحكم", tint: "text-indigo-500 bg-indigo-500/12" },
  { href: "/app/speak", Icon: Mic, en: "Daily speaking", ar: "المحادثة اليومية", tint: "text-emerald-500 bg-emerald-500/12" },
  { href: "/app/podcast", Icon: Radio, en: "Podcast studio", ar: "البودكاست التفاعلي", tint: "text-amber-500 bg-amber-500/12" },
  { href: "/app/argentina", Icon: MapPinned, en: "Argentina map", ar: "خريطة الأرجنتين", tint: "text-sky-500 bg-sky-500/12" },
  { href: "/app/practice", Icon: Sparkles, en: "Smart practice", ar: "الممارسة الذكية", tint: "text-violet-500 bg-violet-500/12" },
  { href: "/app/plan", Icon: CalendarRange, en: "150-day plan", ar: "خطة ١٥٠ يومًا", tint: "text-cyan-500 bg-cyan-500/12" },
  { href: "/app/learn", Icon: Compass, en: "Learning path", ar: "مسار التعلّم", tint: "text-blue-500 bg-blue-500/12" },
  { href: "/app/vocabulary", Icon: BookOpen, en: "Vocabulary", ar: "المفردات", tint: "text-orange-500 bg-orange-500/12" },
  { href: "/app/translate", Icon: Languages, en: "Translator", ar: "المترجم", tint: "text-pink-500 bg-pink-500/12" },
  { href: "/app/conversation", Icon: Bot, en: "AI tutor", ar: "المدرب الذكي", tint: "text-teal-500 bg-teal-500/12" },
  { href: "/app/settings", Icon: Settings, en: "Settings", ar: "الإعدادات", tint: "text-slate-500 bg-slate-500/12" },
];

/** Five primary destinations on mobile screens. */
const mobileNav = [nav[0], nav[2], nav[3], nav[5], nav[6]];

export function Shell({
  children,
  offlineActiveHref,
  onOfflineNavigate,
}: {
  children: ReactNode;
  offlineActiveHref?: string;
  onOfflineNavigate?: (href: string) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, setUser, theme, toggleTheme, lang, setLang, character, online, syncNow, pick, toast } = useApp();
  const [menu, setMenu] = useState(false);
  const activePath = offlineActiveHref ?? pathname;
  useEffect(() => {
    void Promise.resolve().then(() => setMenu(false));
  }, [pathname, offlineActiveHref]);

  const current = [...nav].sort((a, b) => b.href.length - a.href.length).find((n) => activePath === n.href || activePath.startsWith(`${n.href}/`)) ?? nav[0];
  const items: NavItem[] = [
    ...nav,
    ...(user?.role === "admin"
      ? [{ href: "/app/admin", Icon: Shield, en: "Admin", ar: "الإدارة", tint: "text-rose-500 bg-rose-500/12" }]
      : []),
  ];
  const coach = character ? ARGENTINE_CHARACTERS[character] : null;

  function handleNavClick(e: React.MouseEvent, href: string) {
    if (!onOfflineNavigate) return;
    e.preventDefault();
    setMenu(false);
    onOfflineNavigate(href.split("#")[0]);
  }

  async function logout() {
    await fetch("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "logout" }) }).catch(() => undefined);
    setUser(null);
    if (!onOfflineNavigate) {
      router.push("/");
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen flex">
      <CharacterSelector />

      <aside className="hidden md:flex fixed inset-y-0 start-0 w-[256px] flex-col border-e border-[var(--border)] bg-[color-mix(in_srgb,var(--surface)_94%,transparent)] backdrop-blur-xl z-40 px-4 py-6 overflow-y-auto">
        <Link href="/app" onClick={(e) => handleNavClick(e, "/app")} className="flex items-center gap-3 px-2 mb-7 group">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.jpg"
            alt="MARTINTO Logo"
            className="w-10 h-10 rounded-2xl object-cover shadow-md border border-[var(--border)] transition-transform group-hover:scale-105 shrink-0"
          />
          <div>
            <div className="font-extrabold text-lg tracking-tight">MARTINTO<span className="text-[var(--accent)]">.</span></div>
            <div className="text-[10px] uppercase tracking-[.18em] muted">Español · A0—C2</div>
          </div>
        </Link>

        <nav className="flex flex-col gap-1 flex-1">
          {items.map((item) => {
            const active = activePath === item.href || activePath.startsWith(`${item.href}/`);
            const Icon = item.Icon;
            return (
              <Link key={item.href} href={item.href} onClick={(e) => handleNavClick(e, item.href)} className={`nav-link ${active ? "active" : ""}`}>
                <span className={`grid place-items-center w-7 h-7 rounded-xl shrink-0 ${item.tint}`}>
                  <Icon size={15} />
                </span>
                <span className="whitespace-nowrap text-[13px]">{pick(item.en, item.ar)}</span>
                {item.href === "/app/speak" && <span className="ms-auto text-[10px] chip !bg-emerald-500/10 !text-emerald-600 dark:!text-emerald-300">{pick("Offline", "أوفلاين")}</span>}
                {item.href === "/app/argentina" && <span className="ms-auto text-[10px] chip !bg-sky-500/10 !text-sky-600 dark:!text-sky-300">{pick("Anime", "أنمي")}</span>}
              </Link>
            );
          })}
        </nav>

        {coach && (
          <Link href="/app/settings" onClick={(e) => handleNavClick(e, "/app/settings")} className="card rounded-2xl p-3 mt-4 flex items-center gap-2.5 hover:border-[var(--brand)]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={coach.image} alt={coach.name} className="w-10 h-10 rounded-xl object-cover shrink-0 border border-[var(--border)]" />
            <div className="min-w-0">
              <div className="text-xs font-black truncate">{pick(coach.name, coach.nameAr)}</div>
              <div className="text-[10px] muted truncate">{coach.id === "boy" ? pick("Male AR Voice", "صوت ولد أرجنتيني") : pick("Female AR Voice", "صوت بنت أرجنتينية")}</div>
            </div>
          </Link>
        )}

        <Link
          href="/app/settings#mobile-app"
          onClick={(e) => handleNavClick(e, "/app/settings")}
          className="nav-link mt-2 border border-dashed border-[var(--brand)]/35 bg-[var(--brand)]/5 hover:bg-[var(--brand)]/10"
        >
          <span className="grid place-items-center w-7 h-7 rounded-xl bg-indigo-500/15 text-[var(--brand)]">📱</span>
          <span className="font-bold text-xs">{pick("Android APK & iPhone", "تحميل للأندرويد والآيفون")}</span>
        </Link>

        <div className="card rounded-2xl p-4 mt-3 bg-gradient-to-br from-indigo-50 to-orange-50 dark:from-indigo-950/75 dark:to-slate-900/80 border border-[var(--border)]">
          <div className="text-sm font-bold mb-1 flex items-center gap-1.5">
            <span>{pick("Keep your streak", "حافظ على سلسلتك")}</span>
            <Flame size={15} className="text-orange-500" />
          </div>
          <p className="text-xs muted leading-relaxed">{pick("10 minutes a day takes you further than cramming.", "عشر دقائق يومياً أفضل من المذاكرة المكثفة.")}</p>
        </div>
        {user && (
          <button onClick={logout} className="nav-link mt-3 w-full text-start">
            <span className="grid place-items-center w-7 h-7 rounded-xl soft"><LogOut size={14} /></span>
            <span>{pick("Sign out", "تسجيل الخروج")}</span>
          </button>
        )}
      </aside>

      <div className="flex-1 md:ms-[256px] min-w-0 max-w-full">
        <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-xl">
          <div className="mx-auto max-w-[1180px] px-3 sm:px-4 md:px-8 h-14 sm:h-16 flex items-center gap-2 sm:gap-3">
            <Link href="/app" onClick={(e) => handleNavClick(e, "/app")} className="md:hidden inline-flex items-center gap-1.5 sm:gap-2 text-base sm:text-xl font-extrabold shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.jpg" alt="MARTINTO Logo" className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl object-cover border border-[var(--border)] shrink-0" />
              <span>MARTINTO<span className="text-[var(--accent)]">.</span></span>
            </Link>
            <div className="hidden md:block min-w-0">
              <div className="font-bold text-sm truncate">{pick(current.en, current.ar)}</div>
              <div className="text-[11px] muted truncate">{pick("Your Spanish journey", "رحلتك مع اللغة الإسبانية")}</div>
            </div>
            <div className="ms-auto flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button onClick={() => { setLang(lang === "en" ? "ar" : "en"); toast(lang === "en" ? "Arabic interface enabled" : "English interface enabled"); }} className="btn btn-ghost btn-sm !px-2 sm:!px-3" title="Switch interface language">{lang === "en" ? "عربي" : "EN"}</button>
              <button onClick={toggleTheme} className="btn btn-ghost btn-sm !px-2 sm:!px-2.5" aria-label="Toggle theme">{theme === "light" ? <Moon size={15} /> : <Sun size={15} />}</button>
              <button onClick={syncNow} className={`btn btn-ghost btn-sm !px-2 sm:!px-3 ${online ? "" : "text-rose-500"}`} title="Sync offline changes">
                {online ? <Cloud size={15} /> : <CloudOff size={15} />}
                <span className="hidden sm:inline">{online ? pick("Online", "متصل") : pick("Offline", "بدون اتصال")}</span>
              </button>
              {user ? (
                <Link href="/app/settings" onClick={(e) => handleNavClick(e, "/app/settings")} className="flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1 ps-1 pe-1 sm:pe-3 shrink-0">
                  {coach ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={coach.image} alt={coach.name} className="w-7 h-7 rounded-full object-cover" />
                  ) : (
                    <span className="grid place-items-center w-7 h-7 rounded-full bg-indigo-100 dark:bg-indigo-900 text-sm">{user.avatar}</span>
                  )}
                  <span className="text-xs font-bold hidden sm:block">{user.name}</span>
                </Link>
              ) : (
                <Link href="/login" className="btn btn-primary btn-sm">{pick("Sign in", "دخول")}</Link>
              )}
              <div className="md:hidden">
                <button className="btn btn-ghost btn-sm !px-2 sm:!px-2.5" onClick={() => setMenu(!menu)} aria-label={pick("Menu", "القائمة")}>
                  <Menu size={17} />
                </button>
              </div>
            </div>
          </div>
          {menu && (
            <div className="md:hidden border-t border-[var(--border)] bg-[var(--surface)] px-3 py-3 grid grid-cols-2 gap-1.5 max-h-[calc(100dvh-4rem)] overflow-y-auto pop">
              {items.map((item) => {
                const Icon = item.Icon;
                return (
                  <Link key={item.href} href={item.href} onClick={(e) => handleNavClick(e, item.href)} className={`nav-link !px-2.5 !py-2.5 min-w-0 ${activePath === item.href ? "active" : ""}`}>
                    <Icon size={15} className="shrink-0" />
                    <span className="truncate text-xs sm:text-sm">{pick(item.en, item.ar)}</span>
                  </Link>
                );
              })}
              {user && (
                <button onClick={logout} className="nav-link col-span-2 !px-2.5 !py-2.5">
                  <LogOut size={15} className="shrink-0" />
                  <span className="text-xs sm:text-sm">{pick("Sign out", "تسجيل الخروج")}</span>
                </button>
              )}
            </div>
          )}
        </header>
        {!online && <div className="bg-amber-500 text-amber-950 text-center text-xs font-bold py-1.5 px-3">{pick("You're offline — downloaded lessons and saved vocabulary still work.", "أنت بدون اتصال — الدروس المحمّلة والمفردات المحفوظة تعمل.")}</div>}
        <main className="mx-auto max-w-[1180px] px-3 sm:px-4 md:px-8 py-4 sm:py-6 md:py-10 pb-24 sm:pb-28 md:pb-12 min-w-0 w-full">{children}</main>
      </div>

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[color-mix(in_srgb,var(--surface)_92%,transparent)] backdrop-blur-xl border-t border-[var(--border)] shadow-[0_-8px_28px_-14px_rgba(20,16,48,0.28)] grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
        {mobileNav.map((item) => {
          const Icon = item.Icon;
          const active = activePath === item.href || activePath.startsWith(`${item.href}/`);
          return (
            <Link key={item.href} href={item.href} onClick={(e) => handleNavClick(e, item.href)} className={`flex flex-col items-center gap-0.5 py-2.5 px-1 min-w-0 text-[10px] font-semibold ${active ? "text-[var(--brand)]" : "muted"}`}>
              <Icon size={18} />
              <span className="truncate max-w-full">{pick(item.en.split(" ")[0], item.ar.split(" ")[0])}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
