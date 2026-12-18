export type PdfSignatureRole = "diocesan_secretary" | "human_resource_officer";

export interface PdfSignature {
  role: PdfSignatureRole;
  roleLabel: "Diocesan Secretary" | "Human Resource Officer";
  name: string;
}
