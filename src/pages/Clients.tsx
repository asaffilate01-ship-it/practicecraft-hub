import { useEffect,useRef,useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Search, Pencil, Trash2, Archive, ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { WorkspacePageHeader } from "@/components/layout/WorkspacePageHeader";
import {usePermissions} from "@/hooks/usePermissions";
import {Link} from "react-router-dom";

const entityLabels: Record<string, string> = {
  ltd: "Ltd", sole_trader: "Sole Trader", partnership: "Partnership",
  llp: "LLP", charity: "Charity", trust: "Trust",
};

const statusColor: Record<string, "default" | "secondary" | "outline"> = {
  active: "default", prospect: "secondary", dormant: "outline", ceased: "outline",
};

const emptyForm = {
  legal_name: "", trading_name: "", entity_type: "ltd", status: "active",
  email: "", phone: "", company_number: "", vat_number: "", utr: "", nino: "", paye_reference: "", charity_number: "",
};

export default function Clients() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const {tenantId,userKind,loading,can}=usePermissions();
  const allowed=!!tenantId&&!!user&&!loading&&userKind==="staff"&&can("clients","view");
  const mayEdit=allowed&&can("clients","edit");
  const scope=allowed?tenantId+":"+user?.id:"";
  const scopeRef=useRef(scope);scopeRef.current=scope;
  const [uncertain,setUncertain]=useState(false);
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [editClient, setEditClient] = useState<any>(null);
  const [form, setForm] = useState(emptyForm);
  const [statusFilter, setStatusFilter] = useState<string>("all");

  useEffect(()=>{setEditClient(null);setShowAdd(false);setForm(emptyForm);setUncertain(false);setSearch("");},[scope]);
  useEffect(()=>{scopeRef.current=scope;return()=>{scopeRef.current="";};},[scope]);
  const clientQuery=useQuery({queryKey:["clients",tenantId,user?.id,allowed],enabled:allowed,queryFn:async()=>{
    const result=await supabase.from("clients").select("*",{count:"exact"}).eq("tenant_id",tenantId!).order("legal_name").limit(500);
    if(result.error||result.count==null)throw new Error("Client list unavailable.");
    return {rows:result.data,count:result.count};
  }});
  const clients=clientQuery.isSuccess&&!clientQuery.isError?clientQuery.data.rows:[];
  const isLoading=clientQuery.isLoading;
  const confirmWrite=async()=>{
    if(!mayEdit||!tenantId||!user||uncertain||scopeRef.current!==scope)throw new Error("Client changes are unavailable.");
    if(!form.legal_name.trim()||form.legal_name.trim().length>240)throw new Error("Enter a valid legal name.");
    const auth=await supabase.auth.getUser();
    if(auth.error||auth.data.user?.id!==user.id||scopeRef.current!==scope)throw new Error("Session changed.");
  };
  const refresh=()=>{for(const key of ["clients","client","clients-selector","selected-client-label","client-workspace-bar","global-practice-search"])void queryClient.invalidateQueries({queryKey:[key]});};

  const addClient = useMutation({
    mutationFn: async () => {
      await confirmWrite();
      const {data,error} = await supabase.from("clients").insert({
        tenant_id: tenantId!,
        legal_name: form.legal_name.trim(),
        trading_name: form.trading_name.trim() || null,
        entity_type: form.entity_type as any,
        status: form.status as any,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        company_number: form.company_number.trim() || null,
        vat_number: form.vat_number.trim() || null,
        utr: form.utr.trim() || null,
        nino: form.nino.trim() || null,
        paye_reference: form.paye_reference.trim() || null,
        charity_number: form.charity_number.trim() || null,
      }).select("id").single();
      if(error||!data){setUncertain(true);throw new Error("Client creation could not be confirmed; reconcile the list before retrying.");}
    },
    onSuccess: () => {
      refresh();
      setShowAdd(false);
      setForm(emptyForm);
      toast.success("Client added");
    },
    onError: (e) => toast.error(e.message),
  });

  const updateClient = useMutation({
    mutationFn: async () => {
      await confirmWrite();
      if(!editClient||!clients.some(c=>c.id===editClient.id&&c.updated_at===editClient.updated_at))throw new Error("Client record changed; reopen it.");
      const {data,error} = await supabase.from("clients").update({
        legal_name: form.legal_name.trim(),
        trading_name: form.trading_name.trim() || null,
        entity_type: form.entity_type as any,
        status: form.status as any,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        company_number: form.company_number.trim() || null,
        vat_number: form.vat_number.trim() || null,
        utr: form.utr.trim() || null,
        nino: form.nino.trim() || null,
        paye_reference: form.paye_reference.trim() || null,
        charity_number: form.charity_number.trim() || null,
      }).eq("tenant_id",tenantId!).eq("id",editClient.id).eq("updated_at",editClient.updated_at).select("id").single();
      if(error||!data){setUncertain(true);throw new Error("Client update could not be confirmed; reconcile the list before retrying.");}
    },
    onSuccess: () => {
      refresh();
      setEditClient(null);
      setForm(emptyForm);
      toast.success("Client updated");
    },
    onError: (e) => toast.error(e.message),
  });

  const archiveClient = useMutation({
    mutationFn: async ({ id, archive }: { id: string; archive: boolean }) => {
      if(!mayEdit||uncertain||scopeRef.current!==scope||!tenantId||!user)throw new Error("Client status changes are unavailable.");
      const record=clients.find(c=>c.id===id);
      if(!record)throw new Error("Client record unavailable.");
      const auth=await supabase.auth.getUser();
      if(auth.error||auth.data.user?.id!==user.id||scopeRef.current!==scope)throw new Error("Session changed.");
      const updates: any = { status: archive ? "ceased" : "active" };
      if (archive) updates.archived_at = new Date().toISOString();
      else updates.archived_at = null;
      const {data,error}=await supabase.from("clients").update(updates).eq("tenant_id",tenantId).eq("id",id).eq("updated_at",record.updated_at).select("id").single();
      if(error||!data){setUncertain(true);throw new Error("Status change could not be confirmed; reconcile the current record.");}
    },
    onSuccess: (_, { archive }) => {
      refresh();
      toast.success(archive ? "Client archived" : "Client restored");
    },
    onError: (e) => toast.error(e.message),
  });

  const openEdit = (client: any, e: React.MouseEvent) => {
    e.stopPropagation();
    if(!mayEdit||uncertain)return;
    setForm({
      legal_name: client.legal_name || "",
      trading_name: client.trading_name || "",
      entity_type: client.entity_type || "ltd",
      status: client.status || "active",
      email: client.email || "",
      phone: client.phone || "",
      company_number: client.company_number || "",
      vat_number: client.vat_number || "",
      utr: client.utr || "",
      nino: client.nino || "",
      paye_reference: client.paye_reference || "",
      charity_number: client.charity_number || "",
    });
    setEditClient(client);
  };

  const filtered = clients.filter((c: any) => {
    const matchSearch = c.legal_name.toLowerCase().includes(search.toLowerCase()) ||
      (c.email && c.email.toLowerCase().includes(search.toLowerCase())) ||
      (c.trading_name && c.trading_name.toLowerCase().includes(search.toLowerCase()));
    const matchStatus = statusFilter === "all" || c.status === statusFilter;
    return matchSearch && matchStatus;
  });

  const renderClientFormFields = () => (
    <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Legal Name *</Label>
          <Input value={form.legal_name} onChange={(e) => setForm({ ...form, legal_name: e.target.value })} placeholder="ACME Ltd" />
        </div>
        <div className="space-y-2">
          <Label>Trading Name</Label>
          <Input value={form.trading_name} onChange={(e) => setForm({ ...form, trading_name: e.target.value })} placeholder="ACME" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Entity Type</Label>
          <Select value={form.entity_type} onValueChange={(v) => setForm({ ...form, entity_type: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(entityLabels).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Status</Label>
          <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="prospect">Prospect</SelectItem>
              <SelectItem value="dormant">Dormant</SelectItem>
              <SelectItem value="ceased">Ceased</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Email</Label>
          <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="info@acme.co.uk" />
        </div>
        <div className="space-y-2">
          <Label>Phone</Label>
          <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="020 1234 5678" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Company Number</Label>
          <Input value={form.company_number} onChange={(e) => setForm({ ...form, company_number: e.target.value })} placeholder="12345678" />
        </div>
        <div className="space-y-2">
          <Label>VAT Number</Label>
          <Input value={form.vat_number} onChange={(e) => setForm({ ...form, vat_number: e.target.value })} placeholder="GB123456789" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>UTR</Label>
          <Input value={form.utr} onChange={(e) => setForm({ ...form, utr: e.target.value })} placeholder="1234567890" />
        </div>
        <div className="space-y-2">
          <Label>NINO</Label>
          <Input value={form.nino} onChange={(e) => setForm({ ...form, nino: e.target.value })} placeholder="AB123456C" />
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>PAYE Reference</Label>
          <Input value={form.paye_reference} onChange={(e) => setForm({ ...form, paye_reference: e.target.value })} placeholder="123/AB456" />
        </div>
        <div className="space-y-2">
          <Label>Charity Number</Label>
          <Input value={form.charity_number} onChange={(e) => setForm({ ...form, charity_number: e.target.value })} placeholder="1234567" />
        </div>
      </div>
    </div>
  );

  if(!allowed)return <p role="status">{loading?"Checking client access…":"Client workspace access unavailable."}</p>;
  return (
    <div className="space-y-6">
      <WorkspacePageHeader eyebrow="Single client record" title="Clients" description="Manage the practice portfolio, ownership, services and compliance work from one client record." actions={<Button disabled={!mayEdit||uncertain} className="gap-2" onClick={() => { setForm(emptyForm); setShowAdd(true); }}>
          <Plus className="w-4 h-4" /> Add Client
        </Button>} />

      {uncertain&&<p role="alert" className="text-sm text-destructive">A save was not confirmed. Refresh and reconcile the record before reopening.</p>}
      <p className="text-xs text-muted-foreground">Client history is retained. Use archive rather than permanent deletion; the visible list is limited to the first 500 accessible clients.</p>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[12rem] max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input placeholder="Search clients..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="active">Active</SelectItem>
                <SelectItem value="prospect">Prospect</SelectItem>
                <SelectItem value="dormant">Dormant</SelectItem>
                <SelectItem value="ceased">Ceased</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
          {clientQuery.isError ? <div role="alert">Client records unavailable. <Button variant="outline" onClick={()=>void clientQuery.refetch()}>Retry</Button></div> : isLoading ? (
            <div className="py-12 text-center text-muted-foreground">Loading...</div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              {clients.length === 0 ? "No clients yet. Add your first client to get started." : "No clients match your filters."}
            </div>
          ) : (
            <><p className="mb-3 text-xs text-muted-foreground">Showing {filtered.length} of {clientQuery.data?.count??"—"} accessible records (local filters on the loaded list).</p><div className="overflow-x-auto"><Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Client Name</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>VAT No.</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead className="w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((c: any) => (
                  <TableRow key={c.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/clients/${c.id}`)}>
                    <TableCell>
                      <div>
                        <Link to={"/clients/"+c.id} className="font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring">{c.legal_name}</Link>
                        {c.trading_name && <span className="text-xs text-muted-foreground ml-2">t/a {c.trading_name}</span>}
                      </div>
                    </TableCell>
                    <TableCell><Badge variant="secondary" className="text-xs">{entityLabels[c.entity_type] || c.entity_type}</Badge></TableCell>
                    <TableCell><Badge variant={statusColor[c.status] || "outline"} className="text-xs capitalize">{c.status}</Badge></TableCell>
                    <TableCell className="text-sm text-muted-foreground">{c.vat_number || "—"}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{c.email || "—"}</TableCell>
                    <TableCell>
                      <div className="flex gap-0.5">
                        <Button variant="ghost" size="icon" disabled={!mayEdit||uncertain} className="h-11 w-11" onClick={(e) => openEdit(c, e)} aria-label="Edit client">
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" disabled={!mayEdit||uncertain||archiveClient.isPending} className="h-11 w-11" onClick={(e) => { e.stopPropagation(); if(window.confirm((c.status==="ceased"?"Restore ":"Archive ")+c.legal_name+"?"))archiveClient.mutate({ id: c.id, archive: c.status !== "ceased" }); }} aria-label={c.status === "ceased" ? "Restore client" : "Archive client"}>
                          {c.status === "ceased" ? <ArchiveRestore className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        </Button>

                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table></div></>
          )}
        </CardContent>
      </Card>

      {/* Add Client Dialog */}
      <Dialog open={showAdd&&mayEdit} onOpenChange={setShowAdd}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>Add New Client</DialogTitle></DialogHeader>
          {renderClientFormFields()}
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>Cancel</Button>
            <Button onClick={() => addClient.mutate()} disabled={!mayEdit||uncertain||!form.legal_name.trim() || addClient.isPending}>
              {addClient.isPending ? "Adding..." : "Add Client"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Client Dialog */}
      <Dialog open={!!editClient&&mayEdit} onOpenChange={(open) => { if (!open) { setEditClient(null); setForm(emptyForm); } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit Client</DialogTitle>
          </DialogHeader>
          {renderClientFormFields()}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setEditClient(null); setForm(emptyForm); }}>Cancel</Button>
            <Button onClick={() => updateClient.mutate()} disabled={!mayEdit||uncertain||!form.legal_name.trim() || updateClient.isPending}>
              {updateClient.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
