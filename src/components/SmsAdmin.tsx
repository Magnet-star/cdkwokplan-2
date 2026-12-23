import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { ArrowLeft, MessageSquare, ShieldCheck, Send, Trash2 } from "lucide-react";
import {
  clearSmsSettings,
  getSmsSettings,
  saveSmsSettingsFn,
  sendTestSms,
  sendTestSmsTemp,
} from "@/lib/integrations.functions";
import { supabase } from "@/integrations/supabase/client";

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}
export function maskSecret(value: string): string {
  if (!value) return "";
  if (value.length <= 4) return "••••";
  return `••••••••${value.slice(-4)}`;
}
export function SmsAdmin() {
  const qc = useQueryClient();
  const load = useServerFn(getSmsSettings);
  const save = useServerFn(saveSmsSettingsFn);
  const clear = useServerFn(clearSmsSettings);
  const test = useServerFn(sendTestSmsTemp);

  const { data } = useQuery({ queryKey: ["sms-settings"], queryFn: () => load() });

  const [provider, setProvider] = useState("blessedtexts");
  const [apiUrl, setApiUrl] = useState("");
  const [senderId, setSenderId] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [testPhone, setTestPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [settings, setSettings] = useState<any>();
  const [messages, setMessages] = useState<any>();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const loadSmsSettings = async () => {
      const { data: sms_m }: { data: any } = await supabase
        .from("sms_messages")
        .select("id, created_at, recipient, status, error")
        .order("created_at", { ascending: false })
        .limit(10);
      const { data: i_s }: { data: any } = await supabase
        .from("integration_settings")
        .select("values")
        .eq("key", "sms");
      setMessages(sms_m);
      setSettings(i_s[0]?.values);
    };
    loadSmsSettings();
    setIsLoading(false);
  }, []);

  const onSave = async () => {
    setBusy(true);
    try {
      await save({
        data: {
          provider: provider.trim() || "blessedtexts",
          apiUrl: apiUrl.trim(),
          senderId: senderId.trim(),
          enabled,
          apiKey,
        },
      });
      toast.success("SMS settings saved");
      await qc.invalidateQueries({ queryKey: ["sms-settings"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save settings");
    } finally {
      setBusy(false);
    }
  };

  const onTest = async () => {
    if (!testPhone.trim()) {
      toast.error("Enter a phone number to test");
      return;
    }
    setBusy(true);
    try {
      const res = await test({ data: { phone: testPhone.trim() } });
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      await qc.invalidateQueries({ queryKey: ["sms-settings"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Test failed");
    } finally {
      setBusy(false);
    }
  };

  const onClear = async () => {
    if (!confirm("Remove the saved SMS credentials?")) return;
    setBusy(true);
    try {
      await clear({});
      toast.success("Credentials removed");
      await qc.invalidateQueries({ queryKey: ["sms-settings"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not clear credentials");
    } finally {
      setBusy(false);
    }
  };

  console.log(messages);
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-md bg-primary/10 text-primary">
          <MessageSquare className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">SMS Settings</h1>
          <p className="text-sm text-muted-foreground">
            Key in your Blessed Texts (or other provider) API key.
          </p>
        </div>
        {data && (
          <Badge variant={data.ready ? "default" : "secondary"} className="gap-1">
            <ShieldCheck className="h-3 w-3" />
            {data.ready ? "Live" : "Not configured"}
          </Badge>
        )}
      </div>

      {isLoading ? (
        <p className="text-sm text-muted-foreground">Loading settings…</p>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Provider credentials</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Provider</Label>
                  <Input
                    value={settings?.provider ?? ""}
                    onChange={(e) => setProvider(e.target.value)}
                    placeholder="blessedtexts"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Sender ID</Label>
                  <Input
                    value={settings?.senderId ?? ""}
                    onChange={(e) => setSenderId(e.target.value)}
                    placeholder="e.g. CDKITALE"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Label>API key</Label>
                  {settings?.apiKey && (
                    <span className="font-mono text-xs text-muted-foreground">
                      {maskSecret(settings.apiKey)}
                    </span>
                  )}
                </div>
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={settings?.apiKey ?? ""}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    settings?.apiKey
                      ? "Leave blank to keep the saved key"
                      : "Paste your Blessed Texts API key"
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label>API endpoint</Label>
                <Input
                  value={settings?.apiUrl ?? ""}
                  onChange={(e) => setApiUrl(e.target.value)}
                  placeholder="https://sms.blessedtexts.com/api/sms/v1/sendsms"
                />
                <p className="text-xs text-muted-foreground">
                  Leave the default unless your provider gave you a different address.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <Button onClick={onSave} disabled={busy}>
                  Save settings
                </Button>
                <Button
                  variant="ghost"
                  className="text-destructive"
                  onClick={onClear}
                  disabled={busy}
                >
                  <Trash2 className="mr-1 h-4 w-4" /> Clear credentials
                </Button>
              </div>
              {data?.updatedAt && (
                <p className="text-xs text-muted-foreground">
                  Last updated {new Date(data.updatedAt).toLocaleString()}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Send a test message</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-48 flex-1 space-y-1.5">
                  <Label>Phone number</Label>
                  <Input
                    value={testPhone}
                    onChange={(e) => setTestPhone(e.target.value)}
                    placeholder="07XX XXX XXX"
                    inputMode="tel"
                  />
                </div>
                <Button variant="outline" onClick={onTest} disabled={busy}>
                  <Send className="mr-1 h-4 w-4" /> Send test
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                The wording of messages is edited when sending real-time sms.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent messages</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {messages?.length > 0 ? (
                messages?.map((m: any) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                  >
                    <span className="font-mono">{m.recipient}</span>
                    <span className="font-mono">Vehicle_request</span>
                    <Badge variant={m.status === "sent" ? "default" : "secondary"}>
                      {m.status}
                    </Badge>
                    <span className="text-muted-foreground">
                      {new Date(m.created_at).toLocaleString()}
                    </span>
                    {m.error && <span className="w-full text-destructive">{m.error}</span>}
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  No messages have been attempted yet.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">How it works</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>1. Get your API key and approved sender ID from Blessed Texts.</p>
              <p>2. Paste them above, switch messaging on and save.</p>
              <p>3. Send a test message to your own phone to confirm delivery.</p>
            </CardContent>
          </Card>
        </div>
      )}
    </main>
  );
}
