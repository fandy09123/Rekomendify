import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  MapPin,
  Compass,
  ArrowRight,
  QrCode,
  ShieldCheck,
  ChevronRight,
  ChevronLeft,
  LoaderCircle,
  LocateFixed,
  Search,
  Sparkles,
  HelpCircle,
  CheckCircle2,
  Store,
  Newspaper,
  BookOpen,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { z } from "zod";
import { listPublishedRegions } from "@/lib/public-data";
import { PageShell } from "@/components/rekomendify";
import { COMPANY_NAME } from "@/lib/contact";
import { toast } from "sonner";
import { isStandalone, consumeLaunchRedirect } from "@/lib/last-region";
import { ShareButton } from "@/components/share-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { distanceBetweenCoordinatesKm, GEOLOCATION_OPTIONS } from "@/lib/geo";
import { selectGuestRegion } from "@/lib/guest-session";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

const homeSearch = z.object({ qr: z.enum(["not_found", "inactive"]).optional() });

export interface RegionOption {
  id: string;
  slug: string;
  name: string;
  tagline?: string | null;
  coordinates?: string | null;
}

const WELCOME_STORAGE_KEY = "desaku:welcome-guide:v1";

export const Route = createFileRoute("/")({
  validateSearch: homeSearch,
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:url", content: "/" },
      { title: "Desaku — Aplikasi Jelajah Desa & Wisata Lokal" },
      {
        name: "description",
        content:
          "Aplikasi panduan wisata, potensi lokal, dan informasi desa digital oleh PT Rekomendasi Pilihan Utama. Scan QR di lokasi desa atau pilih desa tujuan Anda.",
      },
      { property: "og:title", content: "Desaku — Aplikasi Jelajah Desa & Wisata Lokal" },
      {
        property: "og:description",
        content:
          "Platform digitalisasi desa dan panduan wisata hyperlocal. Dikelola resmi oleh PT Rekomendasi Pilihan Utama.",
      },
    ],
    links: [{ rel: "canonical", href: "/" }],
  }),
  loader: async ({ context }: { context: any }) => {
    try {
      return await context.queryClient.ensureQueryData({
        queryKey: ["regions"],
        queryFn: () => listPublishedRegions(),
      });
    } catch {
      return [] as RegionOption[];
    }
  },
  component: Home,
});

function Home() {
  const initialData = Route.useLoaderData();
  const { data: regions = [] } = useQuery({
    queryKey: ["regions"],
    queryFn: () => listPublishedRegions(),
    initialData: initialData as RegionOption[],
  });

  const [searchTerm, setSearchTerm] = useState("");
  const [gpsCoordinates, setGpsCoordinates] = useState<string | null>(null);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // State untuk panduan & sambutan warga desa
  const [showWelcome, setShowWelcome] = useState(false);
  const [welcomeStep, setWelcomeStep] = useState(0);

  // Cek apakah warga baru pertama kali membuka aplikasi
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const hasSeen = window.localStorage.getItem(WELCOME_STORAGE_KEY);
      if (hasSeen !== "1") {
        setShowWelcome(true);
      }
    } catch {
      // Abaikan jika mode privat
    }
  }, []);

  const handleFinishWelcome = () => {
    try {
      window.localStorage.setItem(WELCOME_STORAGE_KEY, "1");
    } catch {
      // Abaikan
    }
    setShowWelcome(false);
    setTimeout(() => {
      searchInputRef.current?.focus();
    }, 200);
  };

  const visibleRegions = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLocaleLowerCase("id");
    const regionList = (regions as unknown as RegionOption[]) ?? [];
    const filtered = regionList.filter((region) => {
      if (!normalizedSearch) return true;
      return `${region.name} ${region.tagline ?? ""}`
        .toLocaleLowerCase("id")
        .includes(normalizedSearch);
    });

    if (!gpsCoordinates) return filtered;
    return filtered
      .map((region, index) => ({
        region,
        index,
        distance: distanceBetweenCoordinatesKm(gpsCoordinates, region.coordinates),
      }))
      .sort((left, right) => {
        if (left.distance === null && right.distance !== null) return 1;
        if (left.distance !== null && right.distance === null) return -1;
        if (left.distance !== null && right.distance !== null && left.distance !== right.distance) {
          return left.distance - right.distance;
        }
        return left.index - right.index;
      })
      .map(({ region }) => region);
  }, [gpsCoordinates, regions, searchTerm]);

  const { qr } = Route.useSearch();
  const navigate = useNavigate();

  const locateNearbyVillages = () => {
    setGpsMessage(null);
    if (!navigator.geolocation) {
      setGpsMessage("Lokasi otomatis tidak tersedia. Silakan cari nama desa secara manual.");
      searchInputRef.current?.focus();
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setGpsCoordinates(`${position.coords.latitude},${position.coords.longitude}`);
        setGpsMessage("Desa terdekat sudah diurutkan lebih dulu.");
        setLocating(false);
      },
      (error) => {
        const isDenied =
          error.code === 1 ||
          (typeof GeolocationPositionError !== "undefined" &&
            error.code === GeolocationPositionError.PERMISSION_DENIED);
        const isTimeout =
          error.code === 3 ||
          (typeof GeolocationPositionError !== "undefined" &&
            error.code === GeolocationPositionError.TIMEOUT);

        const message = isDenied
          ? "Izin lokasi belum diberikan. Anda tetap bisa mencari desa secara manual."
          : isTimeout
            ? "Lokasi belum ditemukan. Silakan cari nama desa secara manual."
            : "Lokasi tidak tersedia saat ini. Silakan cari nama desa secara manual.";
        setGpsMessage(message);
        setLocating(false);
        searchInputRef.current?.focus();
      },
      GEOLOCATION_OPTIONS,
    );
  };

  useEffect(() => {
    if (qr === "not_found") toast.error("QR tidak dikenali. Pastikan kode benar.");
    if (qr === "inactive") toast.info("QR ini belum dipasang ke lokasi mana pun.");
  }, [qr]);

  // Alur pemulihan kata sandi Supabase
  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = window.location.hash.replace(/^#/, "");
    if (!hash) return;
    const p = new URLSearchParams(hash);
    if (p.get("type") === "recovery" || p.get("error") || p.get("access_token")) {
      window.location.replace(`/reset-password#${hash}`);
    }
  }, []);

  // PWA/Mobile: Hanya pada cold-start, lanjutkan ke desa terakhir yang dibuka
  useEffect(() => {
    if (!isStandalone() || qr) return;
    if (typeof window !== "undefined" && window.location.hash) return;
    const last = consumeLaunchRedirect();
    if (last) navigate({ to: "/r/$slug", params: { slug: last }, replace: true });
  }, [navigate, qr]);

  const year = new Date().getFullYear();

  return (
    <PageShell>
      <div className="batik-bg min-h-screen">
        <div className="mx-auto max-w-md px-5 pt-8 pb-10">
          {/* Header Identitas Aplikasi */}
          <div className="mb-6 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                <Compass className="size-5" />
              </div>
              <div className="min-w-0">
                <span className="block truncate font-display text-xl leading-none text-ink">
                  Desaku
                </span>
                <span className="text-[10px] font-medium tracking-wide text-primary uppercase">
                  Aplikasi Desa Digital
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setWelcomeStep(0);
                  setShowWelcome(true);
                }}
                className="h-8 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-primary"
                title="Buka panduan penggunaan"
              >
                <HelpCircle className="size-4" />
                <span className="hidden sm:inline">Panduan</span>
              </Button>
              <ShareButton />
            </div>
          </div>

          {/* Hero Banner Aplikasi */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            <h1 className="font-display text-3xl font-bold leading-tight text-ink sm:text-4xl">
              Jelajahi Potensi & <span className="text-primary">Wisata Desa</span>
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Panduan interaktif destinasi wisata, UMKM lokal, dan ragam agenda budaya desa di
              sekitar Anda.
            </p>
          </motion.div>

          {/* Banner Bantuan untuk Warga Baru */}
          <div className="mt-4 flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5">
            <div className="flex items-center gap-2.5">
              <Sparkles className="size-4 text-primary shrink-0" />
              <p className="text-xs text-foreground font-medium">Baru pertama kali masuk?</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setWelcomeStep(0);
                setShowWelcome(true);
              }}
              className="text-xs font-semibold text-primary underline hover:text-primary/80"
            >
              Lihat Cara Pakai
            </button>
          </div>

          {/* Tombol Aksi Cepat: Scan QR */}
          <div className="mt-5">
            <Link
              to="/scan"
              className="group flex items-center justify-between rounded-2xl border border-primary/20 bg-primary/5 p-4 transition-all hover:bg-primary/10 hover:shadow-soft active:scale-[0.99]"
            >
              <div className="flex items-center gap-3.5">
                <div className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
                  <QrCode className="size-5" />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">Scan QR di Lokasi</h2>
                  <p className="text-xs text-muted-foreground">
                    Arahkan kamera ke papan informasi / meja UMKM
                  </p>
                </div>
              </div>
              <ChevronRight className="size-5 text-primary transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>

          {/* Pencarian dan Pemilihan Desa */}
          <div className="mt-8 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Pilih Desa Tujuan
            </h2>
            <span className="text-[11px] font-medium text-muted-foreground">
              {visibleRegions.length} Desa Aktif
            </span>
          </div>

          <div className="mt-3 space-y-2.5">
            <label htmlFor="village-search" className="sr-only">
              Cari nama desa
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="village-search"
                ref={searchInputRef}
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Cari nama desa Anda di sini..."
                autoComplete="off"
                className="pl-9 text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={locateNearbyVillages}
                disabled={locating}
                className="h-8 text-xs gap-1.5"
              >
                {locating ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="size-3.5" />
                )}
                {locating ? "Mencari lokasi…" : "Gunakan lokasi saat ini"}
              </Button>
              {gpsCoordinates && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setGpsCoordinates(null);
                    setGpsMessage(null);
                  }}
                  className="h-8 text-xs text-muted-foreground"
                >
                  Hapus urutan jarak
                </Button>
              )}
            </div>
            {gpsMessage && (
              <p role="status" aria-live="polite" className="text-xs text-muted-foreground">
                {gpsMessage}
              </p>
            )}
          </div>

          <div className="mt-4 space-y-3">
            {regions.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
                Sedang memuat data desa atau belum ada desa yang dipublikasikan.
              </div>
            )}
            {regions.length > 0 && visibleRegions.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border bg-card p-5 text-center text-sm text-muted-foreground">
                Tidak ada desa dengan nama tersebut. Silakan periksa ejaan atau kosongkan kotak
                pencarian.
              </div>
            )}
            {visibleRegions.map((r) => (
              <Link
                key={r.id}
                to="/r/$slug"
                params={{ slug: r.slug }}
                onClick={() => selectGuestRegion(r.id, r.slug)}
                className="group flex items-start gap-3.5 rounded-2xl border border-border bg-card p-4 transition-all hover:border-primary/40 hover:shadow-soft active:scale-[0.99]"
              >
                <div className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent transition-colors group-hover:bg-primary/15 group-hover:text-primary">
                  <MapPin className="size-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="truncate font-display text-base font-semibold leading-snug text-foreground">
                      {r.name}
                    </h3>
                    <span className="flex shrink-0 items-center gap-2">
                      {gpsCoordinates && r.coordinates && (
                        <span className="text-[10px] text-muted-foreground">
                          {(() => {
                            const distance = distanceBetweenCoordinatesKm(
                              gpsCoordinates,
                              r.coordinates,
                            );
                            if (distance === null) return "";
                            return distance < 1
                              ? `${Math.round(distance * 1000)} m`
                              : `${distance.toFixed(1)} km`;
                          })()}
                        </span>
                      )}
                      <ArrowRight className="size-4 text-muted-foreground opacity-60 transition-all group-hover:translate-x-1 group-hover:text-primary group-hover:opacity-100" />
                    </span>
                  </div>
                  {r.tagline && (
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{r.tagline}</p>
                  )}
                  <p className="mt-1 text-[11px] font-medium text-primary flex items-center gap-1">
                    <span>Ketuk untuk masuk ke desa</span>
                    <ChevronRight className="size-3" />
                  </p>
                </div>
              </Link>
            ))}
          </div>

          {/* Kartu Transparansi Pengembang & Kepatuhan Google Play */}
          <div className="mt-10 rounded-2xl border border-border bg-card/60 p-4 backdrop-blur-sm">
            <div className="flex items-center gap-2 text-foreground">
              <ShieldCheck className="size-4 text-primary" />
              <p className="text-xs font-semibold">Pengembang Resmi</p>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Aplikasi <span className="font-medium text-foreground">Desaku</span> dikembangkan dan
              dikelola oleh <span className="font-semibold text-foreground">{COMPANY_NAME}</span>{" "}
              untuk mendorong digitalisasi desa dan pariwisata hyperlocal berkelanjutan.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border/60 pt-2.5 text-xs">
              <Link to="/tentang" className="font-medium text-primary hover:underline">
                Tentang Aplikasi
              </Link>
              <span className="text-muted-foreground/40">•</span>
              <Link to="/privasi" className="font-medium text-primary hover:underline">
                Kebijakan Privasi
              </Link>
              <span className="text-muted-foreground/40">•</span>
              <Link to="/bantuan" className="font-medium text-primary hover:underline">
                Bantuan
              </Link>
            </div>
          </div>

          {/* Footer Aplikasi */}
          <footer className="mt-8 pt-4 pb-2 text-center">
            <p className="break-words text-[11px] leading-relaxed text-muted-foreground">
              © {year} Desaku. All rights reserved.
              <br />
              Dikelola oleh <span className="font-medium text-foreground/80">{COMPANY_NAME}</span>.
            </p>
          </footer>
        </div>
      </div>

      {/* MODAL SAMBUTAN & PANDUAN LANGKAH DEMI LANGKAH UNTUK WARGA */}
      <Dialog open={showWelcome} onOpenChange={setShowWelcome}>
        <DialogContent className="max-w-sm rounded-3xl p-6 sm:max-w-md">
          <DialogHeader className="text-left">
            {/* Header Progres Langkah */}
            <div className="flex items-center justify-between pb-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary">
                <Sparkles className="size-3.5" />
                {welcomeStep === 0 && "Sambutan Warga"}
                {welcomeStep === 1 && "Langkah 1 dari 2"}
                {welcomeStep === 2 && "Langkah 2 dari 2"}
              </span>
              <div className="flex gap-1">
                {[0, 1, 2].map((idx) => (
                  <span
                    key={idx}
                    className={`h-1.5 rounded-full transition-all ${
                      welcomeStep === idx ? "w-5 bg-primary" : "w-1.5 bg-muted"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* KONTEN STEP 0: SAMBUTAN HANGAT */}
            {welcomeStep === 0 && (
              <div className="space-y-3 pt-2">
                <div className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <Compass className="size-7" />
                </div>
                <DialogTitle className="font-display text-xl font-bold text-foreground">
                  Sugeng Rawuh di Desaku!
                </DialogTitle>
                <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
                  Selamat datang di aplikasi resmi desa digital. Aplikasi ini dirancang sederhana
                  agar warga dan pengunjung dapat dengan mudah mengakses informasi desa.
                </DialogDescription>

                <div className="mt-3 space-y-2 rounded-2xl border border-border/80 bg-muted/40 p-3.5 text-xs text-foreground">
                  <div className="flex items-start gap-2.5">
                    <Newspaper className="size-4 shrink-0 text-primary mt-0.5" />
                    <span>
                      <strong>Info & Pengumuman:</strong> Dapatkan berita resmi langsung dari
                      pengurus desa.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Store className="size-4 shrink-0 text-primary mt-0.5" />
                    <span>
                      <strong>Produk & UMKM:</strong> Dukung usaha warung dan pedagang lokal warga
                      desa.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <MapPin className="size-4 shrink-0 text-primary mt-0.5" />
                    <span>
                      <strong>Wisata Desa:</strong> Temukan tempat rekreasi dan agenda budaya
                      menarik.
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* KONTEN STEP 1: CARA MENCARI DESA */}
            {welcomeStep === 1 && (
              <div className="space-y-3 pt-2">
                <div className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <Search className="size-7" />
                </div>
                <DialogTitle className="font-display text-xl font-bold text-foreground">
                  Bagaimana Cara Menemukan Desa Anda?
                </DialogTitle>
                <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
                  Ada dua cara sangat mudah untuk menemukan desa tujuan Anda:
                </DialogDescription>

                <div className="mt-3 space-y-2.5 text-xs">
                  <div className="rounded-2xl border border-border/80 bg-card p-3 shadow-xs">
                    <p className="font-semibold text-foreground flex items-center gap-1.5">
                      <span className="grid size-4 place-items-center rounded-full bg-primary text-[10px] text-primary-foreground font-bold">
                        1
                      </span>
                      Ketik Nama Desa
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Ketik nama desa Anda pada kotak pencarian (contoh: <em>Mulyosari</em>).
                    </p>
                  </div>

                  <div className="rounded-2xl border border-border/80 bg-card p-3 shadow-xs">
                    <p className="font-semibold text-foreground flex items-center gap-1.5">
                      <span className="grid size-4 place-items-center rounded-full bg-primary text-[10px] text-primary-foreground font-bold">
                        2
                      </span>
                      Gunakan Lokasi Saat Ini
                    </p>
                    <p className="mt-1 text-muted-foreground">
                      Ketuk tombol <strong>"Gunakan lokasi saat ini"</strong>, dan aplikasi akan
                      otomatis menampilkan desa paling dekat dengan posisi Anda.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* KONTEN STEP 2: MASUK & SIMPAN OTOMATIS */}
            {welcomeStep === 2 && (
              <div className="space-y-3 pt-2">
                <div className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                  <CheckCircle2 className="size-7" />
                </div>
                <DialogTitle className="font-display text-xl font-bold text-foreground">
                  Ketuk Nama Desa, Langsung Masuk!
                </DialogTitle>
                <DialogDescription className="text-sm leading-relaxed text-muted-foreground">
                  Setelah nama desa Anda muncul di layar, cukup{" "}
                  <strong>ketuk satu kali pada kartu desa tersebut</strong>.
                </DialogDescription>

                <div className="mt-3 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-xs text-foreground space-y-2">
                  <p className="font-semibold text-primary flex items-center gap-1.5">
                    <ShieldCheck className="size-4" />
                    Tersimpan Otomatis di HP Anda
                  </p>
                  <p className="leading-relaxed text-muted-foreground">
                    Desa pilihan Anda akan diingat oleh aplikasi. Saat membuka aplikasi ini kembali
                    besok, Anda langsung berada di desa Anda tanpa perlu memilih ulang!
                  </p>
                </div>
              </div>
            )}
          </DialogHeader>

          {/* Tombol Aksi Navigasi Tutorial */}
          <div className="mt-6 flex flex-col gap-2 pt-2 border-t border-border/60">
            {welcomeStep === 0 && (
              <>
                <Button
                  type="button"
                  onClick={() => setWelcomeStep(1)}
                  className="w-full gap-2 text-sm font-semibold h-11"
                >
                  <span>Lanjut: Cara Pilih Desa</span>
                  <ChevronRight className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleFinishWelcome}
                  className="w-full text-xs text-muted-foreground"
                >
                  Lewati dan Langsung Cari Desa
                </Button>
              </>
            )}

            {welcomeStep === 1 && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setWelcomeStep(0)}
                  className="gap-1 text-xs h-11 px-3"
                >
                  <ChevronLeft className="size-4" />
                  <span>Kembali</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => setWelcomeStep(2)}
                  className="flex-1 gap-1.5 text-sm font-semibold h-11"
                >
                  <span>Lanjut: Cara Masuk</span>
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            )}

            {welcomeStep === 2 && (
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setWelcomeStep(1)}
                  className="gap-1 text-xs h-11 px-3"
                >
                  <ChevronLeft className="size-4" />
                  <span>Kembali</span>
                </Button>
                <Button
                  type="button"
                  onClick={handleFinishWelcome}
                  className="flex-1 gap-1.5 text-sm font-semibold h-11 bg-primary text-primary-foreground shadow-sm"
                >
                  <span>Saya Paham, Mulai Cari Desa!</span>
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}
