/**
 * How to pay for a reunion (2026-12-03). The details live only in the database
 * (`private.reunion_payment_info`) and come back through `reunion_payment_info`,
 * which answers signed-in classmates with a claimed name only. Nothing about
 * payment recipients is kept in site code.
 */
import { supabaseRpc } from "@/lib/reunion";

export interface PaymentMethod { label: string; lines: string[] }
export interface PaymentInfo {
  reunion: string;
  info: { fee_note: string; methods: PaymentMethod[] };
  updated_at: string | null;
}

const STUB_INFO: PaymentInfo = {
  reunion: "jul2027",
  info: {
    fee_note: "$40 per person · $30 per guest",
    methods: [
      { label: "Demo method A", lines: ["Demo detail 1"] },
      { label: "Demo method B", lines: ["Demo detail 2", "Demo detail 3"] },
    ],
  },
  updated_at: "2026-12-03T18:00:00Z",
};

export async function fetchPaymentInfo(opts: { stub: boolean; accessToken: string | null }, reunion = "jul2027"): Promise<PaymentInfo | null> {
  if (opts.stub) { await new Promise((r) => setTimeout(r, 100)); return STUB_INFO; }
  if (!opts.accessToken) throw new Error("sign-in required");
  return supabaseRpc<PaymentInfo | null>("reunion_payment_info", { p_reunion: reunion }, opts.accessToken);
}
