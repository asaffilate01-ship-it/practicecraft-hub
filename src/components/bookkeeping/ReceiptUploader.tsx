import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { CapturePause, processCaptureBatch, validateCaptureBatch, type CaptureOutcome } from "@/lib/receiptCapture";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Camera, FileCheck2, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";

type ExtractionResult = {
  document_id: string;
  provenance: { provider: "openai"; model: string; schema: string; advisory_only: boolean };
  extraction: {
    supplier_name: string;
    receipt_date?: string;
    currency?: string;
    total_pence: number;
    subtotal_pence?: number;
    vat_pence?: number;
    confidence: "high" | "medium" | "low";
  };
};
type Props = {
  clientId: string;
  tenantId: string;
  accounts: Array<{ id: string; code: string; name: string; account_type: string }>;
};
const money = (v: number | undefined, currency?: string) => {
  if (v == null || !Number.isSafeInteger(v)) return "Requires review";
  // The existing extraction contract stores GBP pence. Do not infer another
  // currency's minor-unit scale from the model output.
  if (currency !== "GBP") return "Currency requires review";
  return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(v / 100);
};

export function ReceiptUploader({ clientId, tenantId }: Props) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { tenantId: activeTenantId, can, loading, userKind } = usePermissions();
  const allowed = !!user && userKind === "staff" && !loading && !!clientId && !!activeTenantId && activeTenantId === tenantId &&
    can("documents", "upload") && can("ledger", "view") && can("ocr", "view");
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const scope = `${tenantId}:${clientId}:${user?.id ?? ""}`;
  const [confirmedScope, setConfirmedScope] = useState("");
  const approved = allowed && confirmedScope === scope;
  const latest = useRef({ scope, allowed, approved });
  useEffect(() => {
    latest.current = { scope, allowed, approved };
    return () => { latest.current = { scope, allowed: false, approved: false }; };
  }, [scope, allowed, approved]);
  useEffect(() => { setConfirmedScope(""); setResult(null); }, [scope]);
  const busy = useRef(false);
  const [batch, setBatch] = useState<{ scope: string; total: number; outcomes: CaptureOutcome<ExtractionResult>[] } | null>(null);
  const [result, setResult] = useState<ExtractionResult | null>(null);

  const scan = useMutation({
    mutationFn: async (files: File[]) => {
      validateCaptureBatch(files);
      setBatch({ scope, total: files.length, outcomes: [] });
      return processCaptureBatch(files, async (file) => {
      if (!allowed || !approved || !latest.current.approved) throw new CapturePause("Confirm authorised provider processing before extraction.");
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          file.size <= 0 || file.size > 10 * 1024 * 1024)
        throw new Error("Choose a JPEG, PNG or WebP receipt up to 10 MB");
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token || session.user.id !== user?.id || latest.current.scope !== scope || !latest.current.allowed || !latest.current.approved) throw new CapturePause("Session or client changed; batch paused.");
      const body = new FormData();
      body.append("file", file);
      body.append("client_id", clientId);
      body.append("provider_consent", "openai_receipt_v1");
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/receipt-ocr`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body,
        signal: AbortSignal.timeout(90_000),
      }).catch(() => { throw new CapturePause("Connection interrupted. Check saved receipts before retrying."); });
      const data = await response.json().catch(() => ({}));
      if ([401, 403, 402, 429].includes(response.status) || response.status >= 500) throw new CapturePause("Extraction paused: check practice provider configuration, access, usage limits and saved evidence before retrying.");
      if (!response.ok) throw new Error(response.status === 409 ? "Duplicate receipt already uploaded." : "Receipt extraction unavailable; verify the review queue before retrying.");
      if (!data.document_id || !data.extraction || data.provenance?.provider !== "openai" || typeof data.provenance.model !== "string" || data.provenance.advisory_only !== true) throw new CapturePause("The configured provider result could not be confirmed. Check the saved evidence before retrying.");
      return data as ExtractionResult;
      }, () => latest.current.scope === scope && latest.current.allowed && latest.current.approved, outcome => {
        setBatch(previous => previous?.scope === scope ? { ...previous, outcomes: [...previous.outcomes, outcome] } : previous);
      });
    },
    onSuccess: outcomes => {
      void queryClient.invalidateQueries({ queryKey: ["receipt-review-extractions", tenantId] });
      void queryClient.invalidateQueries({ queryKey: ["documents-library"] });
      void queryClient.invalidateQueries({ queryKey: ["library-receipt-extractions"] });
      if (latest.current.scope !== scope || !latest.current.allowed) return;
      const saved = outcomes.filter(outcome => outcome.status === "saved");
      if (outcomes.length === 1 && saved[0]?.status === "saved") setResult(saved[0].value);
      if (saved.length) toast.success(`${saved.length} receipt(s) saved for human review. Nothing was posted.`);
    },
    onSettled: () => { busy.current = false; setConfirmedScope(""); },
    onError: (error: Error) => toast.error(error.message),
  });

  const chooseFiles = (files: File[]) => {
    if (!files.length || busy.current || !allowed || !approved) return;
    try { validateCaptureBatch(files); } catch (error) { toast.error((error as Error).message); return; }
    busy.current = true;
    setResult(null);
    scan.mutate(files);
  };
  const visibleBatch = batch?.scope === scope && allowed ? batch : null;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Camera className="h-4 w-4" /> TaxLounge Capture
          </CardTitle>
          <CardDescription>
            Capture up to five JPEG, PNG or WebP receipts (10 MB each) using the practice-approved OpenAI extraction provider. Provider access and usage are separately configured. AI output is a draft, not approval.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex items-start gap-2 rounded-lg border p-3 text-sm"><Checkbox checked={approved} disabled={!allowed || scan.isPending} onCheckedChange={value=>setConfirmedScope(value===true?scope:"")}/><span>I confirm this practice is authorised to send the selected receipt images to its configured external provider for extraction. Do not submit identity documents, payroll records or unrelated sensitive files here.</span></label>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            tabIndex={-1}
            aria-label="Choose receipt images"
            className="sr-only"
            onChange={event => {
              chooseFiles(Array.from(event.target.files ?? []));
              event.currentTarget.value = "";
            }}
          />
          <input ref={cameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" tabIndex={-1} className="sr-only" aria-label="Capture receipt image" onChange={event => { chooseFiles(Array.from(event.target.files ?? [])); event.currentTarget.value = ""; }} />
          <div className="grid gap-2 sm:grid-cols-2">
          <Button className="min-h-11 gap-2" disabled={!approved || scan.isPending} onClick={() => cameraRef.current?.click()}><Camera className="h-4 w-4" /> Take photo</Button>
          <Button variant="outline" className="min-h-11 gap-2" disabled={!approved || scan.isPending}
            onClick={() => inputRef.current?.click()}>
            {scan.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {scan.isPending ? "Extracting…" : "Upload receipts"}
          </Button>
          </div>
          {visibleBatch && <div className="rounded-xl border p-3 text-sm space-y-2" role="status" aria-live="polite">
            <p className="font-medium">{visibleBatch.outcomes.length} of {visibleBatch.total} processed</p>
            <progress className="w-full" aria-label="Receipt batch progress" max={visibleBatch.total} value={visibleBatch.outcomes.length} />
            {visibleBatch.outcomes.map(item => <p key={item.index}>Receipt {item.index + 1}: {item.status === "saved" ? "Saved for review" : item.message}</p>)}
          </div>}
          {!allowed && <p role="status" className="text-xs text-muted-foreground">
            Receipt scanning requires documents.upload, ledger.view and ocr.view for this practice.
          </p>}
          <p className="text-xs text-muted-foreground">If extraction is unavailable or a receipt is unclear, retain it through the evidence library instead. An API error does not mean an earlier save failed.</p>
          <Button variant="outline" className="w-full" disabled={!allowed} onClick={() => navigate("/documents?client="+encodeURIComponent(clientId))}>Save evidence without AI</Button>
          <Button variant="ghost" className="w-full" onClick={() => navigate("/receipt-reviews?client="+encodeURIComponent(clientId))}>
            Open saved receipt review queue
          </Button>
        </CardContent>
      </Card>

      <Dialog open={!!result && allowed && visibleBatch != null} onOpenChange={open => { if (!open) setResult(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCheck2 className="h-5 w-5" /> Extraction saved for review
            </DialogTitle>
          </DialogHeader>
          {result && (
            <div className="space-y-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold">{result.extraction.supplier_name}</span>
                <Badge variant="secondary">{result.extraction.confidence} AI confidence</Badge>
              </div>
              <dl className="grid grid-cols-2 gap-3 rounded-xl bg-muted/40 p-4">
                <div><dt className="text-muted-foreground">Receipt date</dt><dd>{result.extraction.receipt_date || "Missing"}</dd></div>
                <div><dt className="text-muted-foreground">Currency</dt><dd>{result.extraction.currency || "Missing"}</dd></div>
                <div><dt className="text-muted-foreground">Net</dt><dd>{money(result.extraction.subtotal_pence, result.extraction.currency)}</dd></div>
                <div><dt className="text-muted-foreground">VAT</dt><dd>{money(result.extraction.vat_pence, result.extraction.currency)}</dd></div>
                <div className="col-span-2"><dt className="text-muted-foreground">Gross</dt><dd className="font-semibold">{money(result.extraction.total_pence, result.extraction.currency)}</dd></div>
              </dl>
              <p className="text-xs leading-5 text-muted-foreground">
                Source: {result.provenance.provider} · {result.provenance.model}. No journal entry has been created. AI confidence is not assurance that the receipt, business purpose or VAT treatment is correct.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setResult(null)}>Review later</Button>
            <Button onClick={() => {
              if (!result) return;
              const params = new URLSearchParams({ client: clientId, document: result.document_id });
              setResult(null);
              navigate(`/receipt-reviews?${params.toString()}`);
            }}>Open review</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
