import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Forbidden: super admin only");
}

/* ------------------------------------------------------------------ */
/* SMS provider settings                                               */
/* ------------------------------------------------------------------ */

export interface SmsSettingsView {
  provider: string;
  apiUrl: string;
  senderId: string;
  enabled: boolean;
  apiKeyMasked: string;
  hasApiKey: boolean;
  ready: boolean;
  updatedAt: string | null;
  recent: Array<{
    id: number;
    recipient: string;
    body: string | null;
    status: string;
    error: string | null;
    provider_response: string | null;
    created_at: string;
  }>;
}

/** Super admin: read the SMS provider configuration (API key masked) plus recent deliveries. */
export const getSmsSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SmsSettingsView> => {
    await assertAdmin(context);
    const { loadSmsSettings, maskSecret } = await import("@/lib/integrations.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const s = await loadSmsSettings();
    const { data: row } = await supabaseAdmin
      .from("integration_settings")
      .select("updated_at")
      .eq("key", "sms")
      .maybeSingle();
    const { data: logs } = await supabaseAdmin
      .from("sms_messages")
      .select("id, recipient, body, status, error, provider_response, created_at")
      .order("created_at", { ascending: false })
      .limit(10);
    return {
      provider: s.provider,
      apiUrl: s.apiUrl,
      senderId: s.senderId,
      enabled: s.enabled,
      apiKeyMasked: maskSecret(s.apiKey),
      hasApiKey: Boolean(s.apiKey),
      ready: Boolean(s.apiKey && s.senderId && s.enabled),
      updatedAt: (row as { updated_at?: string } | null)?.updated_at ?? null,
      recent: (logs ?? []) as unknown as SmsSettingsView["recent"],
    };
  });

const smsSaveSchema = z.object({
  provider: z.string().trim().min(1).max(60),
  apiUrl: z.string().trim().max(300),
  senderId: z.string().trim().max(30),
  enabled: z.boolean(),
  // Empty string means "keep the stored key".
  apiKey: z.string().trim().max(300),
});

/** Super admin: save SMS provider credentials. A blank API key keeps the saved one. */
export const saveSmsSettingsFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => smsSaveSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { loadSmsSettings, saveSmsSettings, BLESSED_TEXTS_URL } =
      await import("@/lib/integrations.server");
    const current = await loadSmsSettings();
    await saveSmsSettings(
      {
        provider: data.provider,
        apiUrl: data.apiUrl || BLESSED_TEXTS_URL,
        senderId: data.senderId,
        enabled: data.enabled,
        apiKey: data.apiKey || current.apiKey,
      },
      context.userId,
    );
    return { ok: true };
  });

/** Super admin: remove the stored SMS credentials. */
export const clearSmsSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { emptySmsSettings, saveSmsSettings } = await import("@/lib/integrations.server");
    await saveSmsSettings(emptySmsSettings, context.userId);
    return { ok: true };
  });

/** Super admin: send a live test message to any phone number. */
export const sendTestSms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ phone: z.string().trim().min(9).max(20) }).parse(input))
  .handler(async ({ data, context }): Promise<{ ok: boolean; message: string }> => {
    await assertAdmin(context);
    const { readSmsConfig, sendSms, smsMsisdn } = await import("@/lib/sms.server");
    if (!smsMsisdn(data.phone))
      return { ok: false, message: "That phone number does not look valid." };
    const cfg = await readSmsConfig();
    if (!cfg)
      return {
        ok: false,
        message: "Save an API key and sender ID first, and switch messaging on.",
      };
    const res = await sendSms({
      phone: data.phone,
      body: "Test message from the Catholic Diocese of Kitale system. SMS is configured correctly.",
      context: "test",
    });
    return res.sent
      ? { ok: true, message: `Test message sent through ${cfg.provider}.` }
      : {
          ok: false,
          message:
            "The provider did not accept the message. Check the API key, sender ID and account balance.",
        };
  });

/** Super admin: send a custom SMS using the configured provider. */
export const sendSmsMessage = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z
      .object({
        phone: z.string().trim().min(9).max(20),
        body: z.string().trim().min(1).max(1600),
      })
      .parse(input),
  )
  .handler(async ({ data, context }): Promise<{ ok: boolean; message: string }> => {
    const { readSmsConfig, sendSms, smsMsisdn } = await import("@/lib/sms.server");
    if (!smsMsisdn(data.phone))
      return { ok: false, message: "That phone number does not look valid." };
    const cfg = await readSmsConfig();
    if (!cfg)
      return {
        ok: false,
        message: "Save an API key and sender ID first, and switch messaging on.",
      };
    const res = await sendSms({
      phone: data.phone,
      body: data.body,
      context: "vehicle_assignment",
    });
    return res.sent
      ? { ok: true, message: `SMS sent through ${cfg.provider}.` }
      : {
          ok: false,
          message:
            "The provider did not accept the message. Check the API key, sender ID and account balance.",
        };
  });

/** send a live test message to any phone number. */
export const sendTestSmsTemp = createServerFn({ method: "POST" })
  .inputValidator((input) => z.object({ phone: z.string().trim().min(9).max(20) }).parse(input))
  .handler(async ({ data }): Promise<{ ok: boolean; message: string }> => {
    const { readSmsConfig, sendSms, smsMsisdn } = await import("@/lib/sms.server");
    if (!smsMsisdn(data.phone))
      return { ok: false, message: "That phone number does not look valid." };
    const cfg = await readSmsConfig();
    if (!cfg)
      return {
        ok: false,
        message: "Save an API key and sender ID first, and switch messaging on.",
      };
    const res = await sendSms({
      phone: data.phone,
      body: "Test message from the Catholic Diocese of Kitale system. SMS is configured correctly.",
      context: "test",
    });
    return res.sent
      ? { ok: true, message: `Test message sent through ${cfg.provider}.` }
      : {
          ok: false,
          message:
            "The provider did not accept the message. Check the API key, sender ID and account balance.",
        };
  });
