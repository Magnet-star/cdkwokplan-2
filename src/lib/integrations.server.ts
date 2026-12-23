/** Reads/writes integration credentials stored in the private settings table. Server-only. */
function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Never send full secrets back to the browser. */
export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 4) return "••••";
  return `••••••••${value.slice(-4)}`;
}

/* ------------------------------------------------------------------ */
/* SMS provider (Blessed Texts by default)                             */
/* ------------------------------------------------------------------ */

export interface SmsSettings {
  provider: string;
  apiUrl: string;
  apiKey: string;
  senderId: string;
  enabled: boolean;
}

export const BLESSED_TEXTS_URL = "https://sms.blessedtexts.com/api/sms/v1/sendsms";

export const emptySmsSettings: SmsSettings = {
  provider: "blessedtexts",
  apiUrl: BLESSED_TEXTS_URL,
  apiKey: "",
  senderId: "",
  enabled: false,
};

/** Stored settings first, environment variables as a fallback. */
export async function loadSmsSettings(): Promise<SmsSettings> {
  let stored: Record<string, unknown> = {};
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("integration_settings")
      .select("values")
      .eq("key", "sms")
      .maybeSingle();
    stored = ((data as { values?: Record<string, unknown> } | null)?.values ?? {}) as Record<
      string,
      unknown
    >;
  } catch {
    stored = {};
  }

  return {
    provider: str(stored["provider"]) || process.env["SMS_PROVIDER"] || "blessedtexts",
    apiUrl: str(stored["apiUrl"]) || process.env["SMS_API_URL"] || BLESSED_TEXTS_URL,
    apiKey:
      str(stored["apiKey"]) ||
      process.env["SMS_API_KEY"] ||
      process.env["BLESSEDTEXTS_API_KEY"] ||
      "",
    senderId:
      str(stored["senderId"]) ||
      process.env["SMS_SENDER_ID"] ||
      process.env["BLESSEDTEXTS_SENDER_ID"] ||
      "",
    enabled: stored["enabled"] === undefined ? true : Boolean(stored["enabled"]),
  };
}

export async function saveSmsSettings(values: SmsSettings, userId: string | null): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { error } = await supabaseAdmin.from("integration_settings").upsert(
    {
      key: "sms",
      values: values as unknown as never,
      updated_by: userId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "key" },
  );
  if (error) throw new Error(error.message);
}
