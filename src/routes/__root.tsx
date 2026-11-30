import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { PwaInstallBanner } from "@/components/pwa-install-banner";
import { OfflineBanner } from "@/components/offline-banner";
import { shouldRegisterServiceWorker } from "@/native/capabilities";
import { initNativeShell } from "@/native/shell";
import { attachNativePushHandlers } from "@/native/notifications";
import { registerNativePush } from "@/lib/native-push";
import { trackAppOpen } from "@/lib/analytics";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center batik-bg px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-7xl text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold">Wilayah tidak ditemukan</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Halaman yang Anda cari tidak ada atau belum tersedia.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const localErrorDetails = import.meta.env.DEV
    ? error instanceof Error
      ? `${error.name}: ${error.message}`
      : String(error)
    : null;

  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center batik-bg px-4">
      <div className="max-w-md text-center">
        <h1 className="font-display text-2xl">Halaman gagal dimuat</h1>
        <p className="mt-2 text-sm text-muted-foreground">Coba muat ulang halaman.</p>
        {localErrorDetails && (
          <details className="mt-4 rounded-lg border border-border bg-muted/50 p-3 text-left">
            <summary className="cursor-pointer text-sm font-semibold text-foreground">
              Detail error untuk pemeriksaan lokal
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs text-muted-foreground">
              {localErrorDetails}
            </pre>
          </details>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
          >
            Coba lagi
          </button>
          <a
            href="/"
            className="rounded-full border border-border bg-card px-5 py-2.5 text-sm font-semibold hover:bg-accent/10"
          >
            Beranda
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#c2603a" },
      { title: "Rekomendify — Pemandu Wisata Digital Lokal" },
      {
        name: "description",
        content:
          "Rekomendify adalah pemandu wisata digital hyperlocal yang dikembangkan oleh PT Rekomendasi Pilihan Utama. Jelajahi wilayah wisata, UMKM, dan tempat menarik.",
      },
      { property: "og:title", content: "Rekomendify — Pemandu Wisata Digital" },
      { property: "og:description", content: "Buka, dituntun, jelajahi wilayah." },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Rekomendify" },
      { name: "twitter:card", content: "summary_large_image" },
      // iOS PWA
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "Desa Mulyosari" },
      { name: "mobile-web-app-capable", content: "yes" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest", crossOrigin: "use-credentials" },
      { rel: "icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap",
      },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "@id": "https://www.rekomendify.com/#organization",
              name: "PT REKOMENDASI PILIHAN UTAMA",
              legalName: "PT REKOMENDASI PILIHAN UTAMA",
              url: "https://www.rekomendify.com",
            },
            {
              "@type": "WebSite",
              "@id": "https://www.rekomendify.com/#website",
              url: "https://www.rekomendify.com",
              name: "Rekomendify",
              inLanguage: "id",
              publisher: { "@id": "https://www.rekomendify.com/#organization" },
            },
          ],
        }),
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head suppressHydrationWarning>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  // 1. Registrasi Service Worker untuk PWA Web (tidak dijalankan di APK)
  const SW_UPDATE_THROTTLE_MS = 15 * 60_000;
  useEffect(() => {
    if (!shouldRegisterServiceWorker()) return;

    let reg: ServiceWorkerRegistration | null = null;
    let last = 0;
    let refreshing = false;
    const hadController = !!navigator.serviceWorker.controller;

    const onControllerChange = () => {
      if (refreshing) return;
      if (!hadController) return;
      refreshing = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const check = () => {
      if (!reg || document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - last < SW_UPDATE_THROTTLE_MS) return;
      last = now;
      reg.update().catch(() => {});
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((r) => {
        reg = r;
        last = Date.now();
      })
      .catch((err) => console.warn("[SW] Registrasi gagal:", err));

    document.addEventListener("visibilitychange", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  // 2. Inisialisasi Push Notification Native Android/iOS saat aplikasi dibuka
  useEffect(() => {
    void registerNativePush("desa-wisata-mulyosari");
  }, []);

  // 3. Aktivitas harian (analytics)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const t = window.setTimeout(() => {
      void trackAppOpen();
    }, 4000);
    return () => window.clearTimeout(t);
  }, []);

  // 4. Integrasi tombol Back, Status Bar, & Splash Screen Android
  useEffect(() => {
    return initNativeShell({
      canGoBack: () => router.history.canGoBack(),
      goBack: () => router.history.back(),
    });
  }, [router]);

  // 5. Tap notifikasi native di status bar → navigasi in-app
  useEffect(() => {
    let detach: (() => void) | undefined;
    let cancelled = false;
    void attachNativePushHandlers((path) => {
      void router.navigate({ href: path });
    }).then((off) => (cancelled ? off() : (detach = off)));
    return () => {
      cancelled = true;
      detach?.();
    };
  }, [router]);

  // 6. Sinkronisasi status autentikasi Supabase
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_IN" && event !== "SIGNED_OUT" && event !== "USER_UPDATED") return;
      router.invalidate();
      if (event !== "SIGNED_OUT") queryClient.invalidateQueries();
    });
    return () => sub.subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <Toaster />
      <PwaInstallBanner />
      <OfflineBanner />
    </QueryClientProvider>
  );
}
