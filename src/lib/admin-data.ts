import { supabase } from "@/integrations/supabase/client";
import { isNativeApp } from "@/native/capabilities";
import { myRegion } from "@/lib/admin.functions";

export interface AdminRegionData {
  profile: {
    region_id: string | null;
    is_active: boolean;
  } | null;
  region: {
    id: string;
    name: string;
    slug: string;
    tagline: string | null;
    description: string | null;
    welcome_message: string | null;
    mascot_name: string | null;
    cover_image_url: string | null;
    admin_whatsapp: string | null;
    coordinates: string | null;
    is_published: boolean;
  } | null;
  categories: any[];
  locations: any[];
  couriers: any[];
}

/**
 * Mengambil data wilayah admin secara tangguh.
 * - Di web: Mencoba server function `myRegion()`.
 * - Di APK Android (atau jika server function terhalang Cloudflare):
 *   Langsung query via Supabase Client lokal yang sudah memegang sesi login admin.
 */
export async function fetchAdminRegionData(): Promise<AdminRegionData> {
  // Jika bukan aplikasi native, coba server function terlebih dahulu
  if (!isNativeApp()) {
    try {
      const res = await myRegion();
      if (res) return res as AdminRegionData;
    } catch (err) {
      console.warn("myRegion serverFn gagal, beralih ke query Supabase langsung:", err);
    }
  }

  // Fallback / Direct Supabase Client (khusus APK & proteksi Cloudflare)
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user) {
    throw new Error("Sesi login admin tidak ditemukan. Silakan masuk kembali.");
  }

  const { data: profile, error: profError } = await supabase
    .from("profiles")
    .select("region_id, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profError) {
    throw new Error(`Gagal membaca profil: ${profError.message}`);
  }

  if (!profile?.region_id) {
    return {
      profile: profile ?? null,
      region: null,
      categories: [],
      locations: [],
      couriers: [],
    };
  }

  const [regionRes, catsRes, locsRes, couriersRes] = await Promise.all([
    supabase
      .from("regions")
      .select(
        "id, name, slug, tagline, description, welcome_message, mascot_name, cover_image_url, admin_whatsapp, coordinates, is_published",
      )
      .eq("id", profile.region_id)
      .maybeSingle(),
    supabase
      .from("categories")
      .select("id, region_id, name, slug, icon, color, is_system, sort_order")
      .eq("region_id", profile.region_id)
      .order("sort_order"),
    supabase
      .from("locations")
      .select(
        "id, region_id, category_id, name, slug, description, photo_url, gallery_urls, youtube_url, whatsapp, hours, price_range, coordinates, is_featured, is_published, sort_order",
      )
      .eq("region_id", profile.region_id)
      .order("sort_order"),
    supabase
      .from("couriers")
      .select("id, region_id, name, whatsapp, coordinates, is_active, sort_order")
      .eq("region_id", profile.region_id)
      .order("sort_order"),
  ]);

  if (regionRes.error) {
    throw new Error(`Gagal memuat data wilayah: ${regionRes.error.message}`);
  }

  return {
    profile,
    region: regionRes.data,
    categories: catsRes.data ?? [],
    locations: locsRes.data ?? [],
    couriers: couriersRes.data ?? [],
  };
}
