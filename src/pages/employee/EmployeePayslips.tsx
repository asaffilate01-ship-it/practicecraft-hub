import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import { ukPayslipTaxYear, sumRecordedPence, formatRecordedPence } from "@/lib/employeePayslipSummary";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, FileText, Wallet, Loader2, LogOut } from "lucide-react";
import { toast } from "sonner";

const fmt = formatRecordedPence;

export default function EmployeePayslips() {
  const { user, signOut } = useAuth();
  const { tenantId, userKind, role, loading, can } = usePermissions();
  const allowed = !!user && !!tenantId && !loading && userKind === "portal" && role === "employee" && can("payslips", "view");
  const scope = allowed ? `${tenantId}:${user?.id}` : "";
  const scopeRef = useRef(scope);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [yearFilter, setYearFilter] = useState("all");
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    scopeRef.current = scope;
    setSelectedId(null);
    setYearFilter("all");
    return () => { scopeRef.current = ""; };
  }, [scope]);

  const employeeQuery = useQuery({
    queryKey: ["employee-record", tenantId, user?.id, allowed],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payroll_employees")
        .select("id, first_name, last_name, employer_id, payroll_employers(employer_name)")
        .eq("user_id", user!.id)
        .eq("tenant_id", tenantId!)
        .eq("is_active", true)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: allowed,
    staleTime: 5 * 60_000,
  });

  const employee = allowed && employeeQuery.isSuccess && !employeeQuery.isError ? employeeQuery.data : undefined;
  const payslipsQuery = useQuery({
    queryKey: ["employee-payslips", tenantId, user?.id, employee?.id, allowed],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payslips")
        .select("id, tenant_id, employee_id, document_id, gross_pence, net_pence, tax_pence, ni_employee_pence, pension_employee_pence, student_loan_pence, pay_runs(pay_date, tax_period, period_start, period_end, status)")
        .eq("tenant_id", tenantId!)
        .eq("employee_id", employee!.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
    enabled: allowed && !!employee?.id,
  });

  const payslips = allowed && payslipsQuery.isSuccess && !payslipsQuery.isError ? payslipsQuery.data : [];
  const isLoading = loading || employeeQuery.isLoading || (!!employee && payslipsQuery.isLoading);
  const ready = allowed && !!employee && payslipsQuery.isSuccess && !payslipsQuery.isError;
  const taxYears = [...new Set(payslips.map(p => ukPayslipTaxYear(p.pay_runs?.pay_date)).filter((year): year is string => year !== null))].sort().reverse();
  const filtered = yearFilter === "all" ? payslips : payslips.filter(p => ukPayslipTaxYear(p.pay_runs?.pay_date) === yearFilter);
  const selected = filtered.find(p => p.id === selectedId) ?? null;
  const totalNet = ready ? sumRecordedPence(filtered.map(p => p.net_pence)) : null;
  const totalTax = ready ? sumRecordedPence(filtered.map(p => p.tax_pence)) : null;
  const totalNi = ready ? sumRecordedPence(filtered.map(p => p.ni_employee_pence)) : null;

  const employerName = (employee?.payroll_employers as any)?.employer_name ?? "—";
  const employeeName = employee ? `${employee.first_name} ${employee.last_name}` : "—";

  const handleDownloadPdf = async (payslip: NonNullable<typeof selected>) => {
    if (!allowed || !ready || !payslips.some(p => p.id === payslip.id && p.employee_id === employee?.id && p.document_id === payslip.document_id) || scopeRef.current !== scope) {
      toast.error("Payslip is not available in the current employee workspace.");
      return;
    }
    if (!payslip.document_id) {
      toast.info("PDF not yet available for this payslip.");
      return;
    }
    setDownloading(true);
    try {
      const { data: document, error: documentError } = await supabase
        .from("documents")
        .select("storage_path")
        .eq("id", payslip.document_id)
        .eq("tenant_id", tenantId!)
        .single();
      if (documentError) throw documentError;
      if (scopeRef.current !== scope) return;
      const { data, error } = await supabase.storage
        .from("client-documents")
        .createSignedUrl(document.storage_path, 90);
      if (error) throw error;
      if (data?.signedUrl && scopeRef.current === scope) {
        window.open(data.signedUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to download");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto p-3 sm:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">My Payslips</h1>
            <p className="text-sm text-muted-foreground">{employeeName} — {employerName}</p>
          </div>
          <div className="flex items-center gap-2">
            <Select value={yearFilter} onValueChange={setYearFilter}>
              <SelectTrigger className="w-[150px]"><SelectValue placeholder="All years" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All years</SelectItem>
                {taxYears.map((y) => (
                  <SelectItem key={y} value={y!}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" aria-label="Sign out" title="Sign out" onClick={async () => { await signOut(); window.location.assign("/login"); }}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {!allowed && !loading && <p role="alert" className="rounded-xl border p-4 text-sm">An authorised employee account is required.</p>}
        {allowed && (employeeQuery.isError || payslipsQuery.isError) && <div role="alert" className="rounded-xl border border-destructive/40 p-4 text-sm">Payslip information unavailable. <Button variant="outline" onClick={() => { if (employeeQuery.isError) void employeeQuery.refetch(); if (payslipsQuery.isError && employee) void payslipsQuery.refetch(); }}>Retry</Button></div>}
        <p className="text-sm text-muted-foreground">Totals are for the displayed records only (up to 100 most recent payslips); they are not a year-to-date payroll certificate.</p>
        {/* KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <CardContent className="p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-[hsl(var(--success))]/10 flex items-center justify-center shrink-0">
                <Wallet className="w-4 h-4 text-[hsl(var(--success))]" />
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Displayed net pay</div>
                <div className="text-xl font-semibold">{fmt(totalNet)}</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-destructive/10 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 text-destructive" />
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Displayed tax</div>
                <div className="text-xl font-semibold">{fmt(totalTax)}</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4 text-primary" />
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Displayed NI</div>
                <div className="text-xl font-semibold">{fmt(totalNi)}</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Payslips table */}
        <Card>
          <CardContent className="pt-4">
            {isLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              </div>
            ) : !ready ? (
              <p role="status" className="py-8 text-center text-muted-foreground">Payslips unavailable.</p>
            ) : filtered.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                <Wallet className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">No payslips found.</p>
                <p className="text-xs mt-1">Your payslips will appear here once processed.</p>
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Period</TableHead>
                    <TableHead>Pay Date</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Tax</TableHead>
                    <TableHead className="text-right">NI</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                    <TableHead className="w-16"></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((p: any) => (
                    <TableRow key={p.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setSelectedId(p.id)}>
                      <TableCell className="font-medium">
                        Period {p.pay_runs?.tax_period ?? "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {p.pay_runs?.pay_date
                          ? new Date(p.pay_runs.pay_date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
                          : "—"}
                      </TableCell>
                      <TableCell className="text-right font-mono">{fmt(p.gross_pence)}</TableCell>
                      <TableCell className="text-right font-mono">{fmt(p.tax_pence)}</TableCell>
                      <TableCell className="text-right font-mono">{fmt(p.ni_employee_pence)}</TableCell>
                      <TableCell className="text-right font-mono font-semibold">{fmt(p.net_pence)}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="View payslip" onClick={(e) => { e.stopPropagation(); setSelectedId(p.id); }}>
                          <FileText className="w-3.5 h-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        {/* Payslip detail drawer */}
        <Sheet open={!!selected} onOpenChange={() => setSelectedId(null)}>
          <SheetContent className="sm:max-w-md overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Payslip Detail</SheetTitle>
              <SheetDescription>
                Period {selected?.pay_runs?.tax_period ?? "—"} •{" "}
                {selected?.pay_runs?.pay_date
                  ? new Date(selected.pay_runs.pay_date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
                  : ""}
              </SheetDescription>
            </SheetHeader>
            {selected && (
              <div className="mt-6 space-y-4">
                <Card>
                  <CardContent className="p-4 space-y-2">
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Earnings</div>
                    <div className="flex justify-between text-sm">
                      <span>Gross Pay</span>
                      <span className="font-mono">{fmt(selected.gross_pence)}</span>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4 space-y-2">
                    <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Deductions</div>
                    <div className="flex justify-between text-sm">
                      <span>Income Tax</span>
                      <span className="font-mono text-destructive">{fmt(selected.tax_pence)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span>National Insurance</span>
                      <span className="font-mono text-destructive">{fmt(selected.ni_employee_pence)}</span>
                    </div>
                    {(selected.pension_employee_pence || 0) > 0 && (
                      <div className="flex justify-between text-sm">
                        <span>Pension (Employee)</span>
                        <span className="font-mono text-destructive">{fmt(selected.pension_employee_pence)}</span>
                      </div>
                    )}
                    {(selected.student_loan_pence || 0) > 0 && (
                      <div className="flex justify-between text-sm">
                        <span>Student Loan</span>
                        <span className="font-mono text-destructive">{fmt(selected.student_loan_pence)}</span>
                      </div>
                    )}
                  </CardContent>
                </Card>

                <Card className="bg-primary/5 border-primary/20">
                  <CardContent className="p-4">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-semibold">Net Pay</span>
                      <span className="text-2xl font-bold">{fmt(selected.net_pence)}</span>
                    </div>
                  </CardContent>
                </Card>

                <div className="flex gap-2">
                  <Button
                    className="flex-1 gap-1.5"
                    disabled={downloading || !selected.document_id}
                    onClick={() => handleDownloadPdf(selected)}
                  >
                    {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    Download PDF
                  </Button>

                </div>
              </div>
            )}
          </SheetContent>
        </Sheet>
      </div>
    </div>
  );
}
