"use client";

import { useEffect, useState } from "react";
import { Download, Smartphone } from "lucide-react";
import { useApp } from "@/components/Providers";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const RELEASE_APK_URL =
  "https://github.com/martin22308/Spaniola/releases/download/mobile-latest/MARTINTO-Android.apk";
const EXPO_GO_IOS_URL =
  "exp://u.expo.dev/be9bbc0a-2c68-4f6b-b823-6308f6051dd1";
const EXPO_PREVIEW_WEB_URL =
  "https://expo.dev/accounts/spaniolas-team/projects/spaniola/branches/preview";

export function MobileAppDownload() {
  const { pick, toast } = useApp();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [hasLocalApk, setHasLocalApk] = useState(false);
  const [hasIpa, setHasIpa] = useState(false);
  const [showBuildHelp, setShowBuildHelp] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    fetch("/downloads/MARTINTO-Android.apk", { method: "HEAD" })
      .then((r) => {
        if (r.ok) setHasLocalApk(true);
      })
      .catch(() => undefined);
    fetch("/downloads/MARTINTO-iOS.ipa", { method: "HEAD" })
      .then((r) => {
        if (r.ok) setHasIpa(true);
      })
      .catch(() => undefined);

    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  const apkHref = hasLocalApk ? "/downloads/MARTINTO-Android.apk" : RELEASE_APK_URL;

  async function triggerPwaInstall() {
    if (installPrompt) {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === "accepted") {
        toast(pick("MARTINTO installed on your home screen!", "تم تثبيت MARTINTO على شاشة هاتفك!"));
        setInstallPrompt(null);
      }
      return;
    }
    toast(
      pick(
        "In Chrome/Edge, open the browser menu (⋮) and tap 'Install app' or 'Add to Home screen'.",
        "من متصفح Chrome افتح القائمة (⋮) واضغط «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",
      ),
    );
  }

  return (
    <section id="mobile-app" className="card p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-black text-lg flex items-center gap-2">
            <Smartphone size={19} className="text-[var(--brand)]" />
            <span>{pick("Mobile App Download (Android & iPhone)", "تحميل تطبيق الهاتف (أندرويد وآيفون)")}</span>
          </h2>
          <p className="text-xs muted mt-0.5">
            {pick(
              "Install MARTINTO on Android & iPhone with full offline support, or download the native APK / IPA package.",
              "ثبّت تطبيق MARTINTO على أندرويد وآيفون بالعمل الكامل أوفلاين، أو حمّل ملف APK للأندرويد وحزمة iOS للآيفون.",
            )}
          </p>
        </div>
        <span className="chip !bg-indigo-500/12 !text-[var(--brand)]">📱 Android &amp; iOS</span>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {/* Android Card */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-black text-base">🤖 {pick("Android (APK)", "أندرويد (APK)")}</span>
              <span className="chip !py-0.5 !bg-emerald-500/12 !text-emerald-600 dark:!text-emerald-300">
                {pick("APK Ready", "APK جاهز")}
              </span>
            </div>
            <p className="text-xs muted leading-relaxed">
              {pick(
                "Install directly via Chrome (1-tap offline app) or download the standalone Android APK.",
                "ثبّته مباشرة عبر Chrome كتطبيق مستقل يعمل أوفلاين، أو حمّل ملف التثبيت APK للأندرويد.",
              )}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" onClick={triggerPwaInstall} className="btn btn-primary btn-sm flex-1">
              ⚡ {pick("Install on Android", "تثبيت فوري (أندرويد)")}
            </button>
            <a
              href={apkHref}
              download="MARTINTO-Android.apk"
              target={hasLocalApk ? undefined : "_blank"}
              rel={hasLocalApk ? undefined : "noopener noreferrer"}
              className="btn btn-outline btn-sm"
            >
              <Download size={14} /> {pick("Download APK", "تحميل APK")}
            </a>
          </div>
        </div>

        {/* iPhone Card */}
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-black text-base">🍎 {pick("iPhone & iPad (iOS)", "آيفون وآيباد (iOS)")}</span>
              <span className="chip !py-0.5 !bg-sky-500/12 !text-sky-600 dark:!text-sky-300">
                {hasIpa ? pick("IPA Ready", "IPA جاهز") : pick("Safari App", "تطبيق Safari")}
              </span>
            </div>
            <ol className="text-xs muted leading-relaxed space-y-1 list-decimal list-inside">
              <li>{pick("Open MARTINTO in Safari on your iPhone.", "افتح رابط MARTINTO في متصفح Safari على الآيفون.")}</li>
              <li>{pick("Tap the Share button (⬆️) at the bottom.", "اضغط على زر المشاركة (⬆️) في الأسفل.")}</li>
              <li>{pick("Tap «Add to Home Screen» — works full-screen & offline!", "اختر «إضافة إلى الشاشة الرئيسية» — ويعمل بشاشة كاملة وأوفلاين!")}</li>
            </ol>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            {hasIpa ? (
              <a href="/downloads/MARTINTO-iOS.ipa" download="MARTINTO-iOS.ipa" className="btn btn-outline btn-sm w-full">
                <Download size={14} /> {pick("Download iOS (.ipa)", "تحميل حزمة الآيفون (.ipa)")}
              </a>
            ) : (
              <>
                <a href={EXPO_GO_IOS_URL} className="btn btn-primary btn-sm flex-1">
                  📱 {pick("Open in Expo Go", "فتح في Expo Go")}
                </a>
                <a
                  href={EXPO_PREVIEW_WEB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                >
                  {pick("Expo QR", "رابط Expo")}
                </a>
              </>
            )}
          </div>
        </div>
      </div>

      {showBuildHelp && (
        <div className="rounded-2xl border border-[var(--brand)]/30 bg-[var(--brand)]/6 p-4 text-xs space-y-2 leading-relaxed">
          <div className="font-black text-sm text-[var(--brand)]">
            🛠️ {pick("How to generate your standalone APK & IPA files:", "خطوات استخراج ملف APK للأندرويد و IPA للآيفون:")}
          </div>
          <ol className="list-decimal list-inside space-y-1 muted">
            <li>
              {pick(
                "Upload the project to GitHub (the Capacitor config & GitHub Actions workflow `.github/workflows/build-mobile.yml` are already ready!).",
                "ارفع مجلد المشروع على GitHub (ملف الإعدادات capacitor.config.ts وملف البناء التلقائي .github/workflows/build-mobile.yml جاهزان بالفعل).",
              )}
            </li>
            <li>
              {pick(
                "In GitHub → Actions → «Build Android APK & iOS IPA» → click «Run workflow» and enter your live HTTPS URL.",
                "من GitHub ادخل على Actions ← «Build Android APK & iOS IPA» ← اضغط «Run workflow» وأدخل رابط الموقع.",
              )}
            </li>
            <li>
              {pick(
                "Download `MARTINTO-Android.apk` (and `MARTINTO-iOS.ipa`) from the Artifacts section, or place them inside `public/downloads/` for direct download here.",
                "حمّل ملف MARTINTO-Android.apk (و MARTINTO-iOS.ipa) من قسم Artifacts، ويمكنك وضعهما في مجلد public/downloads/ ليظهر التحميل المباشر هنا.",
              )}
            </li>
          </ol>
        </div>
      )}
    </section>
  );
}
