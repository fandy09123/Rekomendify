import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Pengiriman Notifikasi Massal oleh Admin Wilayah.
 *
 * Mendukung dua target sekaligus:
 * 1. Aplikasi Android Native (FCM Token via Firebase HTTP v1)
 * 2. Pengunjung Web PWA (Web Push RFC 8291 aes128gcm)
 *
 * Keamanan:
 * - Admin hanya bisa mengirim ke wilayah miliknya (dibatasi oleh profile.region_id & is_active).
 * - Dilengkapi anti-spam / deduplikasi 1 menit.
 * - Endpoint yang sudah kadaluwarsa (misal aplikasi di-uninstall) dinonaktifkan otomatis.
 */

const SendInput = z.object({
  entityType: z.enum(["info_post", "location", "ad", "broadcast"]),
  entityId: z.string().max(80).nullable().optional(),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(180),
  path: z.string().trim().max(300).nullable().optional(),
});

export const sendRegionPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: any) => SendInput.parse(data))
  .handler(async ({ data, context }) => {
    // 1. Verifikasi admin desa yang sah dan aktif
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("region_id, is_active")
      .eq("id", context.userId)
      .maybeSingle();

    if (!profile?.region_id || !profile.is_active) {
      throw new Error("Akun Anda belum aktif atau belum terikat ke wilayah desa.");
    }
    const regionId = profile.region_id as string;

    // 2. Baca konfigurasi pengiriman di server
    const { readFcmConfig, sendFcmMessage } = await import("./fcm.server");
    const { readVapidConfig, sendWebPush } = await import("./webpush.server");

    const fcmCfg = readFcmConfig();
    const vapidCfg = readVapidConfig();

    if (!fcmCfg && !vapidCfg) {
      throw new Error(
        "Kredensial notifikasi server (Firebase atau WebPush) belum dikonfigurasi di server.",
      );
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: region } = await supabaseAdmin
      .from("regions")
      .select("slug, name")
      .eq("id", regionId)
      .maybeSingle();

    const safePath =
      data.path && /^\/[\w\-/%.]*$/.test(data.path)
        ? data.path
        : region
          ? `/r/${region.slug}`
          : "/";

    // 3. Pencegahan duplikasi pengiriman dalam 1 menit
    const bucket = Math.floor(Date.now() / 60000);
    const dedupeKey = `${data.entityType}:${data.entityId ?? "none"}:${regionId}:${bucket}`;

    const { data: dispatch, error: dispatchError } = await supabaseAdmin
      .from("push_dispatches")
      .insert({
        region_id: regionId,
        actor_id: context.userId,
        entity_type: data.entityType,
        entity_id: data.entityId ?? null,
        dedupe_key: dedupeKey,
        title: data.title,
        body: data.body,
        url: safePath,
      })
      .select("id")
      .maybeSingle();

    if (dispatchError) {
      if ((dispatchError as any).code === "23505") {
        return { ok: true, duplicated: true, sent: 0, failed: 0, audience: 0 };
      }
      throw new Error(dispatchError.message);
    }

    // 4. Ambil seluruh subscriber aktif desa ini
    const { data: rows } = await supabaseAdmin
      .from("push_region_follows")
      .select("push_subscriptions!inner(id, endpoint, p256dh, auth, is_active)")
      .eq("region_id", regionId);

    const subs = (rows ?? [])
      .map((r: any) => r.push_subscriptions)
      .filter((s: any) => s && s.is_active);

    const payload = {
      title: data.title,
      body: data.body,
      url: safePath,
      tag: `${data.entityType}:${data.entityId ?? dispatch?.id ?? "region"}`,
      regionSlug: region?.slug ?? null,
    };

    let sent = 0;
    let failed = 0;
    const deadEndpoints: string[] = [];

    // 5. Eksekusi pengiriman secara batch (maks 25 paralel)
    for (let i = 0; i < subs.length; i += 25) {
      const chunk = subs.slice(i, i + 25);
      const results = await Promise.all(
        chunk.map(async (s: any) => {
          const endpoint: string = s.endpoint || "";

          // JALUR A: Perangkat Android APK (Capacitor FCM)
          if (endpoint.startsWith("fcm:") || !endpoint.startsWith("http")) {
            if (!fcmCfg) return { ok: false, error: "Firebase belum disetel di server" };
            const fcmToken = endpoint.replace(/^fcm:/, "").trim();
            const res = await sendFcmMessage(fcmToken, payload, fcmCfg);
            if (res.gone) deadEndpoints.push(s.endpoint);
            return res;
          }

          // JALUR B: Browser Web PWA (VAPID)
          if (vapidCfg) {
            const res = await sendWebPush(
              { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth },
              payload,
              vapidCfg,
            );
            if (res.gone) deadEndpoints.push(s.endpoint);
            return res;
          }

          return { ok: false, error: "Metode tidak didukung" };
        }),
      );

      for (const r of results) {
        if (r.ok) sent++;
        else failed++;
      }
    }

    // 6. Nonaktifkan token yang sudah uninstalled agar hemat resource di masa depan
    if (deadEndpoints.length > 0) {
      await supabaseAdmin
        .from("push_subscriptions")
        .update({ is_active: false })
        .in("endpoint", deadEndpoints);
    }

    // 7. Update histori pengiriman
    if (dispatch?.id) {
      await supabaseAdmin
        .from("push_dispatches")
        .update({ sent_count: sent, failed_count: failed })
        .eq("id", dispatch.id);
    }

    return { ok: true, duplicated: false, sent, failed, audience: subs.length };
  });

/** Riwayat pengiriman notifikasi wilayah (untuk tabel riwayat di dashboard admin) */
export const listPushDispatches = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("push_dispatches")
      .select("id, title, body, url, entity_type, sent_count, failed_count, created_at")
      .order("created_at", { ascending: false })
      .limit(30);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

/** Jumlah warga yang mengikuti notifikasi desa */
export const getPushAudience = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("region_id")
      .eq("id", context.userId)
      .maybeSingle();
    if (!profile?.region_id) return { count: 0 };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count } = await supabaseAdmin
      .from("push_region_follows")
      .select("subscription_id, push_subscriptions!inner(is_active)", {
        count: "exact",
        head: true,
      })
      .eq("region_id", profile.region_id)
      .eq("push_subscriptions.is_active", true);
    return { count: count ?? 0 };
  });
