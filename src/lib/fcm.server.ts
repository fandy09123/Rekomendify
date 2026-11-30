/**
 * Firebase Cloud Messaging (FCM) HTTP v1 Server Dispatcher
 *
 * Menggunakan WebCrypto standar (RSASSA-PKCS1-v1_5 SHA-256) untuk menandatangani
 * Google OAuth2 Service Account JWT secara instan tanpa pustaka eksternal Node.
 * Berjalan aman dan native di Cloudflare Workers / Pages / Edge Runtime.
 *
 * Kunci privat tidak pernah keluar dari server (server-only module).
 */

interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export interface FcmPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  regionSlug?: string | null;
}

// Cache token di memori isolate agar pengiriman massal tidak meminta token berulang kali
let cachedToken: { token: string; expiresAt: number } | null = null;

function b64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToBinary(pem: string): Uint8Array {
  const cleaned = pem
    .replace(/-----BEGIN[ A-Z_-]+-----/g, "")
    .replace(/-----END[ A-Z_-]+-----/g, "")
    .replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function readFcmConfig(): FcmConfig | null {
  // 1. Coba baca dari satu kesatuan JSON (Metode Paling Praktis)
  const jsonStr = process.env["FIREBASE_SERVICE_ACCOUNT_JSON"];
  if (jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (parsed.project_id && parsed.client_email && parsed.private_key) {
        return {
          projectId: parsed.project_id,
          clientEmail: parsed.client_email,
          privateKey: parsed.private_key,
        };
      }
    } catch {
      console.error("[FCM] Gagal membaca FIREBASE_SERVICE_ACCOUNT_JSON: format JSON tidak valid.");
    }
  }

  // 2. Fallback: baca variabel terpisah
  const projectId = process.env["FIREBASE_PROJECT_ID"];
  const clientEmail = process.env["FIREBASE_CLIENT_EMAIL"];
  const privateKey = process.env["FIREBASE_PRIVATE_KEY"];

  if (projectId && clientEmail && privateKey) {
    return {
      projectId,
      clientEmail,
      // Normalisasi karakter baris baru \n yang sering ter-escape
      privateKey: privateKey.replace(/\\n/g, "\n"),
    };
  }

  return null;
}

/** Menghasilkan Google OAuth2 Access Token dengan scope firebase.messaging */
async function getGoogleAccessToken(cfg: FcmConfig): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  // Jika token cache masih berlaku lebih dari 5 menit ke depan, gunakan kembali
  if (cachedToken && cachedToken.expiresAt > now + 300) {
    return cachedToken.token;
  }

  const enc = new TextEncoder();
  const binaryKey = pemToBinary(cfg.privateKey);

  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    binaryKey,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );

  const header = b64url(enc.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = b64url(
    enc.encode(
      JSON.stringify({
        iss: cfg.clientEmail,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        exp: now + 3600,
        iat: now,
      }),
    ),
  );

  const signingInput = `${header}.${claims}`;
  const signatureBytes = new Uint8Array(
    await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, enc.encode(signingInput)),
  );

  const signedJwt = `${signingInput}.${b64url(signatureBytes)}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: signedJwt,
    }),
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Google OAuth2 Token gagal: ${res.status} - ${errorText}`);
  }

  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    token: json.access_token,
    expiresAt: now + (json.expires_in || 3600),
  };

  return json.access_token;
}

/** Mengirim notifikasi ke satu token perangkat Android via Firebase HTTP v1 */
export async function sendFcmMessage(
  deviceToken: string,
  payload: FcmPayload,
  cfg: FcmConfig,
): Promise<{ ok: boolean; gone?: boolean; error?: string }> {
  try {
    const accessToken = await getGoogleAccessToken(cfg);
    const endpoint = `https://fcm.googleapis.com/v1/projects/${cfg.projectId}/messages:send`;

    const body = {
      message: {
        token: deviceToken,
        notification: {
          title: payload.title,
          body: payload.body,
        },
        data: {
          url: payload.url,
          tag: payload.tag ?? "desa-pengumuman",
          regionSlug: payload.regionSlug ?? "",
        },
        android: {
          priority: "high",
          notification: {
            channel_id: "desa-notif-channel",
            sound: "default",
            click_action: "FCM_PLUGIN_ACTIVITY",
          },
        },
      },
    };

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    if (res.ok) {
      return { ok: true };
    }

    const errJson = (await res.json().catch(() => ({}))) as any;
    const errorCode = errJson?.error?.details?.[0]?.errorCode || errJson?.error?.status;

    // Perangkat sudah uninstall aplikasi atau token kedaluwarsa
    if (res.status === 404 || errorCode === "UNREGISTERED" || errorCode === "INVALID_ARGUMENT") {
      return { ok: false, gone: true, error: "Token tidak aktif lagi." };
    }

    return { ok: false, error: errJson?.error?.message ?? `HTTP ${res.status}` };
  } catch (err: any) {
    return { ok: false, error: err?.message ?? "Gagal mengirim ke FCM" };
  }
}
