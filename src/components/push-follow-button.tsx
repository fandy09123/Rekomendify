import { useState, useEffect } from "react";
import { Bell, BellRing, Loader2 } from "lucide-react";
import { usePushSubscription } from "@/hooks/use-push-subscription";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isNativeApp } from "@/native/capabilities";
import { registerNativePush, getNativeFollowedSlugs } from "@/lib/native-push";

/**
 * Tombol "Ikuti Wilayah" untuk pengunjung (tanpa login).
 * Berfungsi di Browser PWA (Web Push VAPID) dan di Android APK (FCM Native).
 */
export function PushFollowButton({
  regionSlug,
  regionName,
  className = "",
}: {
  regionSlug: string;
  regionName?: string;
  className?: string;
}) {
  const isNative = isNativeApp();
  const push = usePushSubscription();

  // State khusus native APK
  const [nativeFollowing, setNativeFollowing] = useState(false);
  const [nativeBusy, setNativeBusy] = useState(false);

  useEffect(() => {
    if (isNative) {
      const list = getNativeFollowedSlugs();
      setNativeFollowing(list.includes(regionSlug));
    }
  }, [isNative, regionSlug]);

  // Hindari hidrasi SSR mismatch pada browser
  if (!isNative && !push.ready) return null;
  if (!isNative && (!push.supported || !push.configured)) return null;

  const following = isNative ? nativeFollowing : push.isFollowing(regionSlug);
  const busy = isNative ? nativeBusy : push.busy;

  const onClick = async () => {
    if (isNative) {
      setNativeBusy(true);
      try {
        const ok = await registerNativePush(regionSlug);
        if (ok) {
          setNativeFollowing(true);
          toast.success(
            `Kabar terbaru dari ${regionName || "desa ini"} akan dikirim ke perangkat Anda.`,
          );
        } else {
          toast.error(
            "Izin notifikasi belum diaktifkan. Mohon izinkan notifikasi pada perangkat Anda.",
          );
        }
      } catch (err: any) {
        toast.error(err?.message || "Gagal mengaktifkan notifikasi.");
      } finally {
        setNativeBusy(false);
      }
      return;
    }

    // Jalur Browser / PWA
    if (!push.supported) {
      toast.error("Browser Anda belum mendukung notifikasi push.");
      return;
    }

    if (!push.configured) {
      toast.error("Notifikasi belum dikonfigurasi di server.");
      return;
    }

    const ok = await push.toggleFollow(regionSlug, !following);
    if (ok) {
      toast.success(
        following
          ? "Notifikasi wilayah dimatikan."
          : `Kabar terbaru dari ${regionName || "desa ini"} akan dikirim ke perangkat ini.`,
      );
    } else if (push.error) {
      toast.error(push.error);
    }
  };

  return (
    <section
      className={`mt-4 flex items-center justify-between gap-3 border-l-2 border-primary bg-card px-3 py-3 ${className}`}
      aria-label="Notifikasi desa"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-foreground">
          {following ? "Notifikasi desa aktif" : `Kabar resmi dari ${regionName || "desa ini"}`}
        </p>
        <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
          {following
            ? "Pengumuman penting akan dikirim ke perangkat ini."
            : "Pilih untuk menerima pengumuman penting langsung ke perangkat Anda."}
        </p>
      </div>
      <Button
        type="button"
        size="sm"
        variant={following ? "secondary" : "default"}
        onClick={onClick}
        disabled={busy}
        aria-pressed={following}
        aria-label={
          following
            ? `Matikan notifikasi ${regionName || "desa ini"}`
            : `Aktifkan notifikasi ${regionName || "desa ini"}`
        }
        className="shrink-0"
      >
        {busy ? <Loader2 className="animate-spin" /> : following ? <BellRing /> : <Bell />}
        {following ? "Aktif" : "Aktifkan"}
      </Button>
    </section>
  );
}
