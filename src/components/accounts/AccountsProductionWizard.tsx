import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { retainSavedAccounts, requireReconciledTrialBalance } from "@/lib/accountsDraftMath";
import { readCutoffWorkpapers } from "@/lib/cutoffWorkpapers";
import { CutoffWorkpapers } from "./CutoffWorkpapers";
import { assetSchedule, validateDepreciationDraft } from "@/lib/assetDepreciation";
import { validPence } from "@/lib/taxWorkpaper";
import { exactConfirmationCoverage, requireReviewScope } from "@/lib/accountsReviewIntegrity";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Save, Send, CheckCircle2, LockKeyhole } from "lucide-react";
import { TrialBalanceStep, type TBEntry } from "./TrialBalanceStep";
import { TrialBalanceEvidenceImport } from "./TrialBalanceEvidenceImport";
import { FinancialStatementsStep } from "./FinancialStatementsStep";
import { TaxComputationStep, defaultTaxCompData, type TaxCompData } from "./TaxComputationStep";
import { TaxFormStep } from "./TaxFormStep";
import { DisclosureChecklistStep } from "./DisclosureChecklistStep";
import { FixedAssetScheduleStep, defaultFixedAssetScheduleData, type FixedAssetScheduleData } from "./FixedAssetScheduleStep";
import { NotesToAccountsStep, defaultNotesData, type NotesData } from "./NotesToAccountsStep";
import { DirectorsReportStep, defaultDirectorsReportData, type DirectorsReportData } from "./DirectorsReportStep";
import { EvidenceControlStep } from "./EvidenceControlStep";
import { AccountsComplianceStep } from "./AccountsComplianceStep";
import {
  defaultComplianceProfile,
  evaluateAccountsPreparation,
  type AccountsComplianceProfile,
} from "@/lib/accountsCompliance";
import type { Json, Tables } from "@/integrations/supabase/types";

type AccountsPeriod = Tables<"accounts_periods"> & {
  clients: Pick<Tables<"clients">, "legal_name" | "entity_type" | "company_number" | "utr"> | null;
};

type SavedFormData = {
  formData?: Record<string, string>;
  checks?: Record<string, boolean>;
  checkNotes?: Record<string, string>;
};

type SavedComputedValues = {
  compData?: Partial<TaxCompData>;
  assetData?: Partial<FixedAssetScheduleData>;
  notesData?: Partial<NotesData>;
  directorsData?: Partial<DirectorsReportData>;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unable to save the accounts workpaper.";
}

type Props = {
  period: AccountsPeriod;
  onClose: () => void;
  initialStep?: "tb";
};

export function AccountsProductionWizard({ period, onClose, initialStep }: Props) {
  const { user } = useAuth();
  const { tenantId, role, userKind, can, loading: permissionsLoading } = usePermissions();
  const allowed = !!user && !!tenantId && tenantId === period.tenant_id && userKind === "staff" && !permissionsLoading && can("accounts", "view");
  const mayPrepare = allowed && can("accounts", "prepare");
  const queryClient = useQueryClient();
  const [step, setStep] = useState(initialStep === "tb" ? 2 : 0);
  const [tbEntries, setTbEntries] = useState<TBEntry[]>([]);
  const [compData, setCompData] = useState<TaxCompData>(defaultTaxCompData);
  const [formData, setFormData] = useState<Record<string, string>>({});
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [checkNotes, setCheckNotes] = useState<Record<string, string>>({});
  const [assetData, setAssetData] = useState<FixedAssetScheduleData>(defaultFixedAssetScheduleData);
  const [notesData, setNotesData] = useState<NotesData>(defaultNotesData);
  const [directorsData, setDirectorsData] = useState<DirectorsReportData>(defaultDirectorsReportData);
  const [saving, setSaving] = useState(false);
  const [uncertainSave, setUncertainSave] = useState(false);
  

  const cutoffScope = { periodId: period.id, start: period.period_start, end: period.period_end };
  const entityType = period?.clients?.entity_type || "unknown";
  const genericSupported = ["ltd", "sole_trader", "partnership"].includes(entityType);
  const specialistPath = entityType === "charity" ? "/charities" : entityType === "llp" ? "/partnerships" : null;
  const specialistRoute = specialistPath ? specialistPath + "?" + new URLSearchParams({client: period.client_id, period: period.id}).toString() : null;
  const clientName = period?.clients?.legal_name || "Client";
  const companyNumber = period?.clients?.company_number;
  const utr = period?.clients?.utr;
  const isLtd = entityType === "ltd" || entityType === "llp";

  // Build steps dynamically based on entity type
  const STEPS = [
    { key: "compliance", label: "Compliance" },
    { key: "evidence", label: "Evidence" },
    { key: "tb", label: "Trial Balance" },
    { key: "adj", label: "Adjustments" },
    { key: "fixed_assets", label: "Fixed Assets" },
    { key: "fs", label: "Financial Statements" },
    { key: "notes", label: "Notes" },
    ...(isLtd ? [{ key: "directors_report", label: "Directors' Report" }] : []),
    { key: "tax_comp", label: "Tax Computation" },
    { key: "tax_form", label: "Tax Review Handoff" },
    { key: "checklist", label: "Review Checklist" },
  ];

  const monthsInPeriod = (() => {
    const start = new Date(period.period_start);
    const end = new Date(period.period_end);
    return (end.getFullYear() - start.getFullYear()) * 12 + (end.getMonth() - start.getMonth()) + 1;
  })();

  const { data: existingCompliance, isLoading: complianceLoading, isSuccess: complianceReady, isError: complianceError, refetch: refetchCompliance } = useQuery({
    queryKey: ["accounts-compliance", period?.id, tenantId, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("accounts_compliance_profiles")
        .select("*")
        .eq("tenant_id", tenantId!)
        .eq("period_id", period.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        ...data,
        framework: data.framework as AccountsComplianceProfile["framework"],
        entity_size: data.entity_size as AccountsComplianceProfile["entity_size"],
        rounding_basis: data.rounding_basis as AccountsComplianceProfile["rounding_basis"],
        status: data.status as AccountsComplianceProfile["status"],
        policy_data: (data.policy_data ?? {}) as Record<string, string>,
        disclosure_checks: (data.disclosure_checks ?? {}) as Record<string, boolean>,
      } satisfies AccountsComplianceProfile;
    },
    enabled: allowed && !!period?.id,
  });

  const complianceProfile = existingCompliance
    ?? defaultComplianceProfile(tenantId ?? "", period.id, period.accounts_standard);
  const isLocked = existingCompliance?.status === "locked";
  const canReview = allowed && ["super_admin", "firm_owner", "manager"].includes(role ?? "");

  // Load existing TB entries
  const { data: existingTB, isSuccess: tbReady, isError: tbError, refetch: refetchTB } = useQuery({
    queryKey: ["tb-entries", period?.id, tenantId, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trial_balance_entries")
        .select("*")
        .eq("tenant_id", tenantId!)
        .eq("period_id", period.id)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
    enabled: allowed && !!period?.id,
  });

  // Load existing tax computation
  const { data: existingComp, isSuccess: compReady, isError: compError, refetch: refetchComp } = useQuery({
    queryKey: ["tax-comp", period?.id, tenantId, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("tax_computations")
        .select("*")
        .eq("tenant_id", tenantId!)
        .eq("period_id", period.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: allowed && !!period?.id,
  });

  useEffect(() => {
    if (existingTB && existingTB.length > 0) {
      setTbEntries(existingTB.map((e) => ({
        id: e.id,
        account_code: e.account_code,
        account_name: e.account_name,
        account_type: e.account_type,
        debit_pence: e.debit_pence,
        credit_pence: e.credit_pence,
        adjustment_debit_pence: e.adjustment_debit_pence,
        adjustment_credit_pence: e.adjustment_credit_pence,
        adjustment_notes: e.adjustment_notes || "",
        sort_order: e.sort_order,
        comparative_debit_pence: e.comparative_debit_pence || 0,
        comparative_credit_pence: e.comparative_credit_pence || 0,
      })));
    }
  }, [existingTB]);

  useEffect(() => {
    if (existingComp) {
      const fd = existingComp.form_data as SavedFormData;
      const cv = existingComp.computed_values as SavedComputedValues;
      if (cv?.compData) setCompData({ ...defaultTaxCompData, ...cv.compData });
      if (cv?.assetData) setAssetData({ ...defaultFixedAssetScheduleData, ...cv.assetData });
      if (cv?.notesData) setNotesData({ ...defaultNotesData, ...cv.notesData });
      if (cv?.directorsData) setDirectorsData({ ...defaultDirectorsReportData, ...cv.directorsData });
      if (fd?.formData) setFormData(fd.formData);
      if (fd?.checks) setChecks(fd.checks);
      if (fd?.checkNotes) setCheckNotes(fd.checkNotes);
    }
  }, [existingComp]);

  const sourcesReady = allowed && complianceReady && !complianceError && tbReady && !tbError && compReady && !compError;
  const maySave = genericSupported && mayPrepare && sourcesReady && !uncertainSave && !isLocked && existingCompliance?.status !== "prepared";
  const saveTB = async (): Promise<boolean> => {
    if (!maySave || !tenantId || !period.id) {
      toast.error("Accounts cannot be saved until authorised source records are loaded and unlocked.");
      return false;
    }
    setSaving(true);
    try {
      // A single bulk upsert is non-destructive. Do not replace or delete saved rows.
      const fresh = await supabase.from("trial_balance_entries").select("id, account_code, updated_at, brought_forward, source_period_id", { count: "exact" })
        .eq("tenant_id", tenantId).eq("period_id", period.id);
      if (fresh.error || fresh.count == null || fresh.data.length !== fresh.count) throw new Error("Complete existing trial balance could not be loaded");
      const original = existingTB ?? [];
      if (fresh.data.length !== original.length || fresh.data.some(row => !original.some(saved => saved.id === row.id && saved.updated_at === row.updated_at))) {
        throw new Error("The saved trial balance has changed. Reopen this period and reconcile the latest version.");
      }
      readCutoffWorkpapers(tbEntries, cutoffScope);
      const mapped = retainSavedAccounts(tbEntries, fresh.data);
      const rows = mapped.map(({ row, previous }, i) => ({
        id: previous?.id ?? crypto.randomUUID(), tenant_id: tenantId, period_id: period.id,
        account_code: row.account_code.trim(), account_name: row.account_name.trim(), account_type: row.account_type,
        debit_pence: row.debit_pence, credit_pence: row.credit_pence, adjustment_debit_pence: row.adjustment_debit_pence,
        adjustment_credit_pence: row.adjustment_credit_pence, adjustment_notes: row.adjustment_notes, sort_order: (i + 1) * 10,
        comparative_debit_pence: row.comparative_debit_pence, comparative_credit_pence: row.comparative_credit_pence,
        brought_forward: previous?.brought_forward ?? false, source_period_id: previous?.source_period_id ?? null,
      }));
      const { data, error } = await supabase.from("trial_balance_entries").upsert(rows, { onConflict: "id" }).select("id");
      if (error || data?.length !== rows.length) {
        setUncertainSave(true);
        throw new Error("Trial balance save not confirmed. Check persisted records before resending.");
      }
      const refreshed = await refetchTB();
      if (!refreshed.isSuccess) {
        setUncertainSave(true);
        throw new Error("Trial balance saved but reload failed. Reopen the period before continuing.");
      }
      toast.success("Trial balance saved");
      return true;
    } catch (error: unknown) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveTaxComp = async (): Promise<boolean> => {
    if (!maySave || !tenantId || !period.id) {
      toast.error("Accounts cannot be saved until authorised source records are loaded and unlocked.");
      return false;
    }
    setSaving(true);
    try {
      if (!genericSupported) throw new Error("Use the specialist entity workspace; no generic tax return will be generated for this entity.");
      const compType = entityType === "ltd" ? "ct600" : entityType === "partnership" ? "sa800" : "sa100";
      const fields = [compData.disallowableExpenses, compData.capitalAllowances, ...(entityType === "ltd" ? [compData.tradingLossesBf, compData.otherIncome, compData.charitableDonations] : [compData.otherEmploymentIncome, compData.propertyIncome, compData.savingsInterest, compData.dividendIncome, compData.capitalGains, compData.personalAllowance, compData.pensionContributions, compData.giftAid])];
      if (!fields.every(validPence)) throw new Error("Correct invalid tax workpaper amounts before saving.");
      const payload = {
        tenant_id: tenantId,
        period_id: period.id,
        computation_type: compType,
        form_data: { formData, checks, checkNotes } as Json,
        computed_values: { compData, assetData, notesData, directorsData } as unknown as Json,
        status: "draft",
      };

      if (existingComp) {
        const { error } = await supabase.from("tax_computations").update({
          form_data: payload.form_data,
          computed_values: payload.computed_values,
        }).eq("id", existingComp.id).eq("tenant_id", tenantId).eq("period_id", period.id).select("id").single();
        if (error) throw error;
      } else {
        const { error } = await supabase.from("tax_computations").insert(payload);
        if (error) throw error;
      }
      queryClient.invalidateQueries({ queryKey: ["tax-comp", period.id] });
      toast.success("Tax workpaper saved");
      return true;
    } catch (error: unknown) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveAll = async () => {
    if (!await saveTB()) return false;
    return saveTaxComp();
  };

  const markReady = async () => {
    if (!maySave || saving) return;
    setSaving(true);
    try {
      const verify=async()=>{
        const identity=await supabase.auth.getUser();
        if(identity.error||identity.data.user?.id!==user?.id)throw new Error("Session changed; reopen the accounting period.");
        const [current,profile,controls]=await Promise.all([
          supabase.from("accounts_periods").select("id,tenant_id,client_id,period_start,period_end,status").eq("tenant_id",tenantId!).eq("client_id",period.client_id).eq("id",period.id).single(),
          supabase.from("accounts_compliance_profiles").select("*").eq("tenant_id",tenantId!).eq("period_id",period.id).maybeSingle(),
          supabase.from("year_end_checks").select("check_key,status,notes",{count:"exact"}).eq("tenant_id",tenantId!).eq("client_id",period.client_id).eq("period_id",period.id).limit(200),
        ]);
        if(current.error||!current.data||profile.error||!profile.data)throw new Error("Save the period compliance controls before requesting review.");
        requireReviewScope({tenantId:tenantId!,clientId:period.client_id,periodId:period.id,start:period.period_start,end:period.period_end},current.data,profile.data);
        if(controls.error||controls.count==null||controls.data.length!==controls.count||!exactConfirmationCoverage(controls.data).ready)throw new Error("Complete and document every required year-end confirmation before requesting review.");
        const savedProfile={...profile.data,framework:profile.data.framework as AccountsComplianceProfile["framework"],entity_size:profile.data.entity_size as AccountsComplianceProfile["entity_size"],rounding_basis:profile.data.rounding_basis as AccountsComplianceProfile["rounding_basis"],status:profile.data.status as AccountsComplianceProfile["status"],policy_data:profile.data.policy_data as Record<string,string>,disclosure_checks:profile.data.disclosure_checks as Record<string,boolean>};
        const failed=evaluateAccountsPreparation(savedProfile,tbEntries,entityType).filter(check=>!check.passed);
        if(failed.length)throw new Error("Review preparation is incomplete: "+failed.map(check=>check.label).join("; "));
        return savedProfile;
      };
      const currentProfile=await verify();
      const schedule = assetSchedule(assetData.assets, period.period_start, period.period_end);
      if (!schedule.valid || !schedule.totals) throw new Error("Resolve incomplete fixed asset records and accounting depreciation policies before review.");
      validateDepreciationDraft(tbEntries, schedule.totals.charge);
      readCutoffWorkpapers(tbEntries, cutoffScope);
      retainSavedAccounts(tbEntries, existingTB ?? []);
      requireReconciledTrialBalance(tbEntries, currentProfile.comparatives_required);
      if (!await saveAll()) throw new Error("Review submission stopped because source saving was not confirmed.");
      await verify();
      const { error } = await supabase.rpc("mark_accounts_prepared", { p_period_id: period.id });
      if (error) throw error;
      const prepared=await supabase.from("accounts_compliance_profiles").select("status,prepared_by_user_id").eq("tenant_id",tenantId!).eq("period_id",period.id).single();
      if(prepared.error||prepared.data.status!=="prepared"||prepared.data.prepared_by_user_id!==user?.id){setUncertainSave(true);throw new Error("Prepared status could not be confirmed; reopen and check the saved record.");}
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["accounts-periods"] }),
        queryClient.invalidateQueries({ queryKey: ["accounts-compliance", period.id] }),
      ]);
      toast.success("Accounts marked prepared and sent to independent review");
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Accounts preparation checks failed");
    } finally {
      setSaving(false);
    }
  };

  const currentStep = STEPS[step];

  if (!allowed) return <Card><CardContent className="p-6 text-sm" role="status">Accounts workspace unavailable or access not confirmed. <Button variant="outline" onClick={onClose}>Back</Button></CardContent></Card>;
  if (!genericSupported) return <Card><CardContent className="space-y-3 p-6"><h2 className="font-semibold">Specialist accounts preparation required</h2><p className="text-sm text-muted-foreground">The generic company/sole-trader/partnership wizard does not yet support the reporting and tax treatment for {entityType}. Existing accounting records have not been changed.</p><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={onClose}>Back</Button>{specialistRoute && <Button asChild><Link to={specialistRoute}>Open specialist workbench</Link></Button>}</div></CardContent></Card>;
  if (!sourcesReady) return <Card><CardContent className="p-6 text-sm" role="status">{complianceError || tbError || compError ? "Source workpapers could not be loaded. Editing is paused to protect existing records." : "Loading source workpapers…"} <Button variant="outline" onClick={() => { void refetchCompliance(); void refetchTB(); void refetchComp(); }}>Retry</Button> <Button variant="outline" onClick={onClose}>Back</Button></CardContent></Card>;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              <ArrowLeft className="w-4 h-4 mr-1" /> Back to List
            </Button>
          </div>
          <h2 className="text-xl font-bold mt-1">{clientName}</h2>
          <p className="text-sm text-muted-foreground">
            {new Date(period.period_start).toLocaleDateString("en-GB")} — {new Date(period.period_end).toLocaleDateString("en-GB")}
            <Badge variant="outline" className="ml-2 text-xs capitalize">{entityType.replace("_", " ")}</Badge>
            <Badge variant="outline" className="ml-1 text-xs">{complianceProfile.framework === "frs105" ? "FRS 105" : "FRS 102 Section 1A"}</Badge>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isLocked && <Badge className="gap-1"><LockKeyhole className="h-3 w-3" /> Reviewer locked</Badge>}
          <Button variant="outline" size="sm" onClick={saveAll} disabled={saving || !maySave}>
            <Save className="w-3.5 h-3.5 mr-1" /> {saving ? "Saving…" : "Save All"}
          </Button>
          <Button size="sm" onClick={markReady} disabled={saving || !maySave}>
            <Send className="w-3.5 h-3.5 mr-1" /> Mark Ready for Review
          </Button>
        </div>
      </div>

      {uncertainSave && <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">The previous save could not be verified. Reopen the period and reconcile the stored records before continuing.</p>}
      <p className="text-xs text-muted-foreground">Draft saves preserve existing account rows. Removing a saved account requires a controlled correction workflow. Navigation alone does not complete or approve a step.</p>
      {/* Step indicator */}
      <Card>
        <CardContent className="py-3">
          <div className="flex items-center gap-1 overflow-x-auto">
            {STEPS.map((s, i) => (
              <div key={s.key} className="flex items-center flex-shrink-0">
                <button
                  disabled={saving} aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                    i === step
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground"
                  }`}
                >
                  
                  <span>{i + 1}. {s.label}</span>
                </button>
                {i < STEPS.length - 1 && <div className="w-3 h-px bg-border mx-0.5" />}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Step content */}
      {currentStep.key === "compliance" && !complianceLoading && (
        <AccountsComplianceStep
          periodId={period.id}
          entityType={entityType}
          entries={tbEntries}
          value={complianceProfile}
          canReview={canReview}
          canPrepare={mayPrepare}
          onPrepare={markReady}
          currentUserId={user?.id ?? ""}
          onChanged={async () => { await refetchCompliance(); }}
        />
      )}
      <div className={!maySave && currentStep.key !== "compliance" && currentStep.key !== "evidence" && currentStep.key !== "fixed_assets" && currentStep.key !== "tax_comp" && currentStep.key !== "tax_form" && currentStep.key !== "adj" && currentStep.key !== "tb" ? "pointer-events-none opacity-60" : undefined}>
      {currentStep.key === "evidence" && (
        <EvidenceControlStep
          clientId={period.client_id}
          periodId={period.id}
          periodStart={period.period_start}
          periodEnd={period.period_end}
        />
      )}
      {currentStep.key === "tb" && (
        <div className="space-y-4">
          <TrialBalanceEvidenceImport entries={tbEntries} onChange={rows=>{if(maySave&&!saving)setTbEntries(rows);}} target={{clientId:period.client_id,start:period.period_start,end:period.period_end}} readOnly={!maySave||saving} />
          <TrialBalanceStep entries={tbEntries} onChange={rows=>{if(maySave&&!saving)setTbEntries(rows);}} entityType={entityType} clientId={period.client_id} periodId={period.id} showComparatives readOnly={!maySave||saving} />
        </div>
      )}
      {currentStep.key === "adj" && (
        <div className="space-y-4">
          <CutoffWorkpapers entries={tbEntries} onChange={setTbEntries} scope={cutoffScope} readOnly={!maySave || saving} />
          <TrialBalanceStep entries={tbEntries} onChange={rows=>{if(maySave&&!saving)setTbEntries(rows);}} entityType={entityType} clientId={period.client_id} periodId={period.id} showAdjustments showComparatives readOnly={!maySave||saving} />
        </div>
      )}
      {currentStep.key === "fixed_assets" && (
        <FixedAssetScheduleStep
          data={assetData} onChange={setAssetData}
          entries={tbEntries} onAdjustments={setTbEntries} readOnly={!maySave || saving}
          periodStart={period.period_start} periodEnd={period.period_end}
          entityType={entityType}
        />
      )}
      {currentStep.key === "fs" && (
        <FinancialStatementsStep
          entries={tbEntries} entityType={entityType}
          standard={complianceProfile.framework === "frs105" ? "FRS 105" : "FRS 102 Section 1A"} periodStart={period.period_start}
          periodEnd={period.period_end} clientName={clientName}
          roundingBasis={complianceProfile.rounding_basis}
          comparativesRequired={complianceProfile.comparatives_required}
        />
      )}
      {currentStep.key === "notes" && (
        <NotesToAccountsStep
          notes={notesData} onChange={setNotesData}
          entries={tbEntries} assets={assetData.assets}
          entityType={entityType} periodStart={period.period_start} periodEnd={period.period_end}
          clientName={clientName} standard={complianceProfile.framework === "frs105" ? "FRS 105" : "FRS 102 Section 1A"}
          monthsInPeriod={monthsInPeriod}
        />
      )}
      {currentStep.key === "directors_report" && (
        <DirectorsReportStep
          data={directorsData} onChange={setDirectorsData}
          clientName={clientName} periodStart={period.period_start}
          periodEnd={period.period_end} companyNumber={companyNumber}
        />
      )}
      {currentStep.key === "tax_comp" && (
        <TaxComputationStep entries={tbEntries} entityType={entityType} compData={compData} onChange={setCompData} periodStart={period.period_start} periodEnd={period.period_end} readOnly={!maySave || saving} />
      )}
      {currentStep.key === "tax_form" && (
        <TaxFormStep
          entries={tbEntries} entityType={entityType} compData={compData}
          formData={formData} onFormChange={setFormData}
          periodStart={period.period_start} periodEnd={period.period_end}
          clientName={clientName} companyNumber={companyNumber} utr={utr} readOnly={!maySave || saving}
        />
      )}
      {currentStep.key === "checklist" && (
        <DisclosureChecklistStep entityType={entityType} checks={checks} notes={checkNotes}
          onCheckChange={setChecks} onNotesChange={setCheckNotes}
        />
      )}
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between pt-2">
        <Button variant="outline" disabled={step === 0 || saving} onClick={() => setStep(step - 1)}>
          <ArrowLeft className="w-4 h-4 mr-1" /> Previous
        </Button>
        <span className="text-xs text-muted-foreground">Step {step + 1} of {STEPS.length}</span>
        {step < STEPS.length - 1 ? (
          <Button disabled={saving} onClick={async () => {
            if (maySave && ["tb", "adj"].includes(currentStep.key) && !await saveTB()) return;
            if (maySave && ["tax_comp", "tax_form", "checklist"].includes(currentStep.key) && !await saveTaxComp()) return;
            setStep(step + 1);
          }}>
            Next <ArrowRight className="w-4 h-4 ml-1" />
          </Button>
        ) : (
          <Button onClick={markReady} disabled={saving || !maySave}>
            <Send className="w-4 h-4 mr-1" /> Complete & Submit for Review
          </Button>
        )}
      </div>
    </div>
  );
}
