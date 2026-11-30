/** Identitas tamu dan desa pilihan disimpan lokal; tidak membuat sesi server. */
const GUEST_SESSION_KEY = "rekomendify:guest-session:v1";

export interface GuestSession {
  guestId: string;
  selectedRegionId: string | null;
  selectedRegionSlug: string | null;
}

function createGuestId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();

  if (typeof cryptoApi?.getRandomValues === "function") {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    return `guest-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  }

  return `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function readGuestSession(): GuestSession | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(GUEST_SESSION_KEY);
    if (!stored) return null;
    const value: unknown = JSON.parse(stored);
    if (typeof value !== "object" || value === null) return null;
    const candidate = value as Partial<GuestSession>;
    if (typeof candidate.guestId !== "string" || !candidate.guestId) return null;
    return {
      guestId: candidate.guestId,
      selectedRegionId:
        typeof candidate.selectedRegionId === "string" ? candidate.selectedRegionId : null,
      selectedRegionSlug:
        typeof candidate.selectedRegionSlug === "string" ? candidate.selectedRegionSlug : null,
    };
  } catch {
    return null;
  }
}

/** Membuat atau mengambil identitas lokal saat pengguna benar-benar memilih desa. */
export function getOrCreateGuestSession(): GuestSession | null {
  if (typeof window === "undefined") return null;
  const existing = readGuestSession();
  if (existing) return existing;

  const created: GuestSession = {
    guestId: createGuestId(),
    selectedRegionId: null,
    selectedRegionSlug: null,
  };
  try {
    window.localStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(created));
  } catch {
    // Sesi tetap tersedia untuk alur saat ini walau penyimpanan perangkat dibatasi.
  }
  return created;
}

/** Menyimpan desa yang dipilih tanpa autentikasi atau permintaan jaringan. */
export function selectGuestRegion(regionId: string, regionSlug: string): GuestSession | null {
  if (typeof window === "undefined" || !regionId || !regionSlug) return null;
  const current = getOrCreateGuestSession();
  if (!current) return null;
  const updated: GuestSession = {
    ...current,
    selectedRegionId: regionId,
    selectedRegionSlug: regionSlug,
  };
  try {
    window.localStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(updated));
  } catch {
    // Pilihan tetap berlaku untuk navigasi ini meski localStorage tidak tersedia.
  }
  return updated;
}