import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { PdfSignature, PdfSignatureRole } from "@/lib/pdf-signature";

export const getPdfSignature = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const { data: roleRows, error: roleError } = await supabaseAdmin
      .from("user_roles")
      .select("user_id,role")
      .in("role", ["diocesan_secretary", "human_resource_officer"])
      .limit(2);
    if (roleError) throw new Error(roleError.message);
    if ((roleRows ?? []).length !== 1) {
      throw new Error(
        "Choose exactly one PDF signature role in Users & Roles before downloading this PDF.",
      );
    }

    const role = roleRows![0].role as PdfSignatureRole;
    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", roleRows[0].user_id)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);
    if (!profile?.full_name?.trim()) {
      throw new Error("The PDF signature user must have a full name in their profile.");
    }

    const signature: PdfSignature = {
      role,
      roleLabel:
        role === "diocesan_secretary" ? "Diocesan Secretary" : "Human Resource Officer",
      name: profile.full_name.trim(),
    };
    return signature;
  });
