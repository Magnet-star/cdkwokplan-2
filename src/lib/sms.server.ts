/** SMS delivery through a third-party provider (Blessed Texts by default). Server-only. */

export interface SmsConfig {
  provider: string;
  apiUrl: string;
  apiKey: string;
  senderId: string;
}

/** Reads provider credentials from the admin settings area (env vars as fallback). */
export async function readSmsConfig(): Promise<SmsConfig | null> {
  const { loadSmsSettings } = await import("@/lib/integrations.server");
  const s = await loadSmsSettings();
  if (!s.enabled || !s.apiKey || !s.senderId) return null;
  return { provider: s.provider, apiUrl: s.apiUrl, apiKey: s.apiKey, senderId: s.senderId };
}

/** Kenyan numbers in the 2547XXXXXXXX form providers expect. */
export function smsMsisdn(input: string | null | undefined): string | null {
  const digits = (input ?? "").replace(/\D/g, "");
  let n = digits;
  if (n.startsWith("0")) n = `254${n.slice(1)}`;
  else if (n.startsWith("7") || n.startsWith("1")) n = `254${n}`;
  return /^254(7|1)\d{8}$/.test(n) ? n : null;
}

export function formatKsh(amount: number): string {
  return `KSh ${Math.round(Number(amount) || 0).toLocaleString("en-KE")}`;
}

/** "25 August 2026 — Kitale Showground" for one date of a multi-date campaign. */
export function dayLine(
  day: { event_date: string; venue: string | null } | null | undefined,
): string {
  if (!day?.event_date) return "";
  const d = new Date(`${day.event_date}T00:00:00`);
  const text = Number.isNaN(d.getTime())
    ? day.event_date
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  return day.venue ? `${text} - ${day.venue}` : text;
}

/** "25 August 2026" — the day an online contribution was actually made. */
export function contributionDateLine(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Africa/Nairobi",
  });
}

/** Send one SMS and log the attempt. Never throws — messaging must not break payments. */
export async function sendSms(opts: {
  phone: string | null | undefined;
  body: string;
  context?: string;
  campaignId?: string | null;
  guestId?: string | null;
  orderId?: string | null;
}): Promise<{ sent: boolean; reason?: string }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const phone = smsMsisdn(opts.phone);
  const log = async (fields: Record<string, unknown>) => {
    try {
      await supabaseAdmin.from("sms_messages" as never).insert({
        recipient: phone ?? String(opts.phone ?? ""),
        body: opts.body,
        status: "failed",
        error: null,
        provider_response: null,
        ...fields,
      } as never);
    } catch (e) {
      console.error("[sms] log failed", e);
    }
  };

  if (!phone) {
    await log({
      status: "skipped",
      error: "No valid phone number",
      provider_response: null,
    });
    return { sent: false, reason: "no_phone" };
  }

  const cfg = await readSmsConfig();
  if (!cfg) {
    await log({
      status: "pending_provider",
      error: "SMS provider not configured yet",
      provider_response: null,
    });
    return { sent: false, reason: "not_configured" };
  }

  try {
    const res = await fetch(cfg.apiUrl, {
      method: "POST",
      headers: { "content-type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        api_key: cfg.apiKey,
        sender_id: cfg.senderId,
        message: opts.body,
        phone,
      }),
    });
    const text = (await res.text()).slice(0, 1000);
    // Blessed Texts answers { status_code: "1000", status_desc: "..." } — 1000 means accepted.
    let accepted = res.ok;
    try {
      const json = JSON.parse(text) as { status_code?: string | number };
      if (json && json.status_code !== undefined) accepted = String(json.status_code) === "1000";
    } catch {
      /* non-JSON body: fall back to the HTTP status */
    }
    await log({
      status: accepted ? "sent" : "failed",
      error: accepted ? null : `Provider responded ${res.status}`,
      provider_response: text,
    });
    return { sent: accepted, reason: accepted ? undefined : "provider_error" };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown SMS error";
    await log({
      status: "failed",
      error: message,
      provider_response: message,
    });
    return { sent: false, reason: "provider_error" };
  }
}

/** Acknowledgement wording configured for receipts, so SMS matches the card. */
export async function thankYouTemplate(): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("receipt_settings" as never)
    .select("thank_you_text, sms_thank_you_text")
    .limit(1)
    .maybeSingle();
  const row = data as unknown as { thank_you_text?: string; sms_thank_you_text?: string } | null;
  return (
    (row?.sms_thank_you_text?.trim() || row?.thank_you_text) ??
    "Thank you, {guest}, for your generous contribution towards the {campaign}. May Almighty God bless you abundantly and reward your kindness a hundredfold."
  );
}

/* ------------------------------------------------------------------ */
/* Finance administrator alerts                                        */
/* ------------------------------------------------------------------ */

export interface NotifySettings {
  enabled: boolean;
  onlineText: string;
  guestText: string;
}

const DEFAULT_ONLINE_ALERT =
  "ONLINE CONTRIBUTION: {name} ({phone}) has contributed {amount} towards {campaign} for {item}. Ref: {reference}. {date}";
const DEFAULT_GUEST_ALERT =
  "GUEST PAYMENT CONFIRMED: {name} ({phone}) has paid {amount} towards {campaign}. Ref: {reference}. {date}";

export async function loadNotifySettings(): Promise<NotifySettings> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await supabaseAdmin
      .from("receipt_settings" as never)
      .select("notify_enabled, notify_online_text, notify_guest_text")
      .limit(1)
      .maybeSingle();
    const row = data as unknown as {
      notify_enabled?: boolean;
      notify_online_text?: string;
      notify_guest_text?: string;
    } | null;
    return {
      enabled: row?.notify_enabled ?? true,
      onlineText: row?.notify_online_text?.trim() || DEFAULT_ONLINE_ALERT,
      guestText: row?.notify_guest_text?.trim() || DEFAULT_GUEST_ALERT,
    };
  } catch {
    return { enabled: true, onlineText: DEFAULT_ONLINE_ALERT, guestText: DEFAULT_GUEST_ALERT };
  }
}

/** Phone numbers of every finance administrator. */
export async function financeAdminPhones(): Promise<string[]> {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: roles } = await supabaseAdmin
      .from("user_roles")
      .select("user_id")
      .eq("role", "finance_admin" as never);
    const ids = (roles ?? []).map((r: any) => r.user_id as string);
    if (ids.length === 0) return [];
    const { data: profiles } = await supabaseAdmin.from("profiles").select("phone").in("id", ids);
    const phones = (profiles ?? [])
      .map((p: any) => smsMsisdn(p.phone))
      .filter((p: string | null): p is string => Boolean(p));
    return Array.from(new Set(phones));
  } catch {
    return [];
  }
}

function fillAlert(
  template: string,
  vars: {
    name: string;
    phone: string;
    amount: number;
    campaign: string;
    item?: string;
    reference?: string | null;
    date?: string | null;
  },
): string {
  return template
    .replace(/\{name\}/gi, vars.name)
    .replace(/\{phone\}/gi, vars.phone || "no number")
    .replace(/\{amount\}/gi, formatKsh(vars.amount))
    .replace(/\{campaign\}/gi, vars.campaign)
    .replace(/\{item\}/gi, vars.item ?? "")
    .replace(/\{reference\}/gi, vars.reference ?? "-")
    .replace(/\{date\}/gi, vars.date ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 480);
}
