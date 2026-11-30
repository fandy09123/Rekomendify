import { Capacitor } from "@capacitor/core";
import {
  PushNotifications,
  type Token,
  type ActionPerformed,
  type PushNotificationSchema,
} from "@capacitor/push-notifications";
import { supabase } from "@/integrations/supabase/client";

const FOLLOWED_NATIVE_KEY = "rekomendify.native_push_follows.v1";

export function getNativeFollowedSlugs(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(FOLLOWED_NATIVE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveNativeFollowedSlug(slug: string) {
  if (typeof window === "undefined") return;
  try {
    const list = getNativeFollowedSlugs();
    if (!list.includes(slug)) {
      list.push(slug);
      localStorage.setItem(FOLLOWED_NATIVE_KEY, JSON.stringify(list));
    }
  } catch {
    /* abaikan */
  }
}

export async function registerNativePush(
  regionSlug: string = "desa-wisata-mulyosari",
): Promise<boolean> {
  // Hanya jalankan jika berjalan di perangkat fisik (Android / iOS)
  if (!Capacitor.isNativePlatform()) {
    return false;
  }

  try {
    // 1. Buat Notification Channel resmi Android (Wajib untuk Android 8+)
    if (Capacitor.getPlatform() === "android") {
      await PushNotifications.createChannel({
        id: "desa-notif-channel",
        name: "Pengumuman & Info Desa",
        description: "Saluran pemberitahuan pengumuman warga dan situasi desa",
        importance: 5, // High Priority (banner pop-up + suara)
        visibility: 1, // Tampil di lockscreen
        sound: "default",
        vibration: true,
      });
    }

    // 2. Pasang Listener TERLEBIH DAHULU sebelum registrasi
    await PushNotifications.removeAllListeners();

    // Tangkap token FCM dari Firebase
    await PushNotifications.addListener("registration", async (token: Token) => {
      console.log("[Push Native] Token FCM diterima:", token.value);

      try {
        // Simpan langsung ke Supabase Database via RPC (kebal dari blokir Cloudflare 403)
        const { data, error } = await (supabase as any).rpc("register_device_push", {
          p_endpoint: `fcm:${token.value}`,
          p_region_slug: regionSlug,
          p_user_agent: `Capacitor Android (${navigator.userAgent.slice(0, 200)})`,
          p_p256dh: "capacitor-native",
          p_auth: "capacitor-native",
        });

        if (error) {
          console.error("[Push Native] RPC Supabase gagal:", error.message);
        } else {
          console.log("[Push Native] Berhasil tersimpan di database:", data);
          saveNativeFollowedSlug(regionSlug);
        }
      } catch (err) {
        console.error("[Push Native] Gagal memanggil pendaftaran:", err);
      }
    });

    // Tangani error pendaftaran Firebase
    await PushNotifications.addListener("registrationError", (err) => {
      console.error("[Push Native] Registrasi FCM error:", err);
    });

    // Tangani saat ada notifikasi masuk saat aplikasi SEDANG DIBUKA
    await PushNotifications.addListener(
      "pushNotificationReceived",
      (notification: PushNotificationSchema) => {
        console.log("[Push Native] Notifikasi foreground:", notification);
      },
    );

    // Tangani saat banner notifikasi DIKLIK oleh pengguna
    await PushNotifications.addListener(
      "pushNotificationActionPerformed",
      (action: ActionPerformed) => {
        console.log("[Push Native] Notifikasi diklik:", action);
        const targetUrl = action.notification.data?.url;
        if (targetUrl && typeof window !== "undefined") {
          window.location.href = targetUrl;
        }
      },
    );

    // 3. Cek dan Minta Izin ke Pengguna (Pop-up Android)
    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === "prompt") {
      permStatus = await PushNotifications.requestPermissions();
    }

    if (permStatus.receive !== "granted") {
      console.warn("[Push Native] Pengguna belum mengizinkan notifikasi.");
      return false;
    }

    // 4. Daftarkan perangkat ke Firebase
    await PushNotifications.register();
    return true;
  } catch (err) {
    console.error("[Push Native] Inisialisasi notifikasi gagal:", err);
    return false;
  }
}
