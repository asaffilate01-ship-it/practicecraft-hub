import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Mail, Phone, Hash, FileText, Pencil, KeyRound, Calculator, Landmark, ShieldCheck, Sparkles, CreditCard, ArrowRight } from "lucide-react";
import { TasksTab } from "@/components/client/TasksTab";
import { DocumentsTab } from "@/components/client/DocumentsTab";
import { CredentialsTab } from "@/components/client/CredentialsTab";
import { useClientContext } from "@/contexts/ClientContext";
import { ClientActivityTimeline } from "@/components/client/ClientActivityTimeline";
import {useWorkspaceNavigation} from "@/hooks/useWorkspaceNavigation";
import {clientWorkspaceHref,clientWorkspacePaths} from "@/lib/clientWorkspaceNavigation";

const entityLabels: Record<string, string> = {
  ltd: "Ltd Company", sole_trader: "Sole Trader", partnership: "Partnership",
  llp: "LLP", charity: "Charity", trust: "Trust",
};

export default function ClientDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { selectClient,clearClient } = useClientContext();
  const nav=useWorkspaceNavigation();
  const [params,setParams]=useSearchParams();
  const allowed=nav.hasWorkspace("/clients")&&!!id;
  const tabOptions=[{id:"overview",label:"Overview",allowed:true},{id:"tasks",label:"Tasks",allowed:nav.hasWorkspace("/tasks")},{id:"secretarial",label:"Secretarial",allowed:nav.hasWorkspace("/secretarial")},{id:"bookkeeping",label:"Bookkeeping",allowed:nav.hasWorkspace("/bookkeeping")},{id:"vat",label:"VAT",allowed:nav.hasWorkspace("/vat")},{id:"payroll",label:"Payroll",allowed:nav.hasWorkspace("/payroll")},{id:"documents",label:"Documents",allowed:nav.hasWorkspace("/documents")},{id:"credentials",label:"Credentials",allowed:nav.hasWorkspace("/secretarial")&&nav.access.can("secretarial","authcode")}].filter(t=>t.allowed);
  const tab=tabOptions.some(t=>t.id===params.get("tab"))?params.get("tab")!:"overview";

  const clientQuery = useQuery({
    queryKey: ["client","detail",nav.tenantId,nav.user?.id,id,allowed],
    queryFn: async () => {
      const { data, error } = await supabase.from("clients").select("*").eq("tenant_id",nav.tenantId!).eq("id", id!).single();
      if (error) throw error;
      return data;
    },
    enabled: allowed,
  });
  const client=allowed&&clientQuery.isSuccess&&!clientQuery.isError?clientQuery.data:undefined;

  const taskCountQuery = useQuery({
    queryKey: ["client-tasks-count",nav.tenantId,nav.user?.id,id],
    queryFn: async () => {
      const { count, error } = await supabase.from("tasks").select("*", { count: "exact", head: true }).eq("tenant_id",nav.tenantId!).eq("client_id", id!);
      if (error||count==null) throw error??new Error("Count unavailable.");
      return count;
    },
    enabled: !!client&&nav.hasWorkspace("/tasks"),
  });
  const taskCount=taskCountQuery.isSuccess&&!taskCountQuery.isError?taskCountQuery.data:"—";

  useEffect(() => {
    if (client) selectClient(client.id, client.legal_name);
  }, [client, selectClient]);

  if(!allowed)return <p role="status">{nav.loading?"Checking client access…":"Client record access unavailable."}</p>;
  if (clientQuery.isLoading) {
    return <div className="flex items-center justify-center py-20"><div className="animate-spin w-8 h-8 border-4 border-primary border-t-transparent rounded-full" /></div>;
  }

  if (!client) {
    return <Card><CardContent className="p-6 space-y-3" role="alert">Client record unavailable. <Button variant="outline" onClick={()=>void clientQuery.refetch()}>Retry</Button><Button variant="ghost" onClick={()=>{clearClient();navigate("/clients");}}>All clients</Button></CardContent></Card>;
  }

  const infoItems = [
    { label: "Company No.", value: client.company_number, icon: Hash },
    { label: "VAT No.", value: client.vat_number, icon: FileText },
    { label: "Email", value: client.email, icon: Mail },
    { label: "Phone", value: client.phone, icon: Phone },
  ].filter(item => item.value);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start gap-3">
        <Button variant="ghost" size="icon" aria-label="Return to clients" onClick={() => {clearClient();navigate("/clients");}}>
          <ArrowLeft className="w-4 h-4" />
        </Button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="break-words font-serif text-2xl sm:text-3xl font-semibold tracking-tight">{client.legal_name}</h1>
            <Badge variant="secondary" className="text-xs">{entityLabels[client.entity_type] || client.entity_type}</Badge>
            <Badge variant="default" className="text-xs capitalize">{client.status}</Badge>
          </div>
          {client.trading_name && <p className="text-sm text-muted-foreground mt-0.5">t/a {client.trading_name}</p>}
        </div>
        {nav.access.can("clients","edit")&&<Button variant="outline" size="sm" onClick={()=>navigate("/clients")}><Pencil className="w-3.5 h-3.5 mr-1.5"/>Manage client records</Button>}
      </div>

      {infoItems.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {infoItems.map(({ label, value, icon: Icon }) => (
            <Card key={label} className="p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-1"><Icon className="w-3.5 h-3.5" /> {label}</div>
              <p className="font-semibold text-sm">{value}</p>
            </Card>
          ))}
        </div>
      )}

      <Tabs key={client.id} value={tab} onValueChange={value=>{const next=new URLSearchParams(params);if(value==="overview")next.delete("tab");else next.set("tab",value);setParams(next);}}>
        <div className="overflow-x-auto"><TabsList className="w-max min-w-full justify-start h-auto">{tabOptions.map(option=><TabsTrigger key={option.id} value={option.id} className="min-h-11">{option.id==="tasks"?"Tasks ("+taskCount+")":option.label}</TabsTrigger>)}</TabsList></div>

        <TabsContent value="overview" className="mt-4">
          <div className="grid gap-4 xl:grid-cols-[1fr_1.35fr]">
          <Card className="workspace-panel">
            <CardHeader><CardTitle className="text-base">Client Summary</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div><span className="text-muted-foreground">Entity Type:</span> <span className="font-medium ml-2">{entityLabels[client.entity_type]}</span></div>
                <div><span className="text-muted-foreground">Status:</span> <span className="font-medium ml-2 capitalize">{client.status}</span></div>
                {client.utr && <div><span className="text-muted-foreground">UTR:</span> <span className="font-medium ml-2">{client.utr}</span></div>}
                {client.nino && <div><span className="text-muted-foreground">NINO:</span> <span className="font-medium ml-2">{client.nino}</span></div>}
                {client.paye_reference && <div><span className="text-muted-foreground">PAYE Ref:</span> <span className="font-medium ml-2">{client.paye_reference}</span></div>}
                {client.charity_number && <div><span className="text-muted-foreground">Charity No:</span> <span className="font-medium ml-2">{client.charity_number}</span></div>}
              </div>
              <div className="text-xs text-muted-foreground pt-2 border-t">
                Created: {new Date(client.created_at).toLocaleDateString("en-GB")} · Updated: {new Date(client.updated_at).toLocaleDateString("en-GB")}
              </div>
            </CardContent>
          </Card>
          <Card className="workspace-panel">
            <CardHeader><CardTitle className="text-base">Services and workspaces</CardTitle></CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-2">
              {[...new Set([...clientWorkspacePaths(client.entity_type),"/bookkeeping","/vat","/payroll","/aml","/billing"])].flatMap(href=>{const item=nav.workspaces.find(w=>w.url===href);return item?[item]:[];}).map(({title,icon:Icon,url})=>(
                <button key={url} type="button" onClick={()=>navigate(clientWorkspaceHref(url,client.id))} className="group flex min-h-16 items-center gap-3 rounded-xl border bg-card p-3 text-left transition hover:border-primary/30 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted"><Icon className="h-4 w-4"/></span>
                  <span className="min-w-0 flex-1 text-sm font-semibold">{title}</span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-muted-foreground"/>
                </button>
              ))}
            </CardContent>
          </Card>
          </div>
          <div className="mt-4"><ClientActivityTimeline clientId={client.id} /></div>
        </TabsContent>

        {tabOptions.some(t=>t.id==="tasks")&&<TabsContent value="tasks" className="mt-4"><TasksTab clientId={id!} clientName={client.legal_name} /></TabsContent>}

        {tabOptions.some(t=>t.id==="secretarial")&&<TabsContent value="secretarial" className="mt-4"><Card><CardContent className="p-5 space-y-3"><p className="text-sm text-muted-foreground">Continue in the dedicated company secretarial workspace for the selected client.</p><Button onClick={()=>navigate(clientWorkspaceHref("/secretarial",client.id))}>Open company secretarial workspace <ArrowRight className="ml-2 h-4 w-4"/></Button></CardContent></Card></TabsContent>}

        {tabOptions.some(t=>t.id==="bookkeeping")&&<TabsContent value="bookkeeping" className="mt-4"><Card><CardContent className="p-5 space-y-3"><p className="text-sm text-muted-foreground">Continue in the dedicated bookkeeping workspace for the selected client.</p><Button onClick={()=>navigate(clientWorkspaceHref("/bookkeeping",client.id))}>Open bookkeeping workspace <ArrowRight className="ml-2 h-4 w-4"/></Button></CardContent></Card></TabsContent>}

        {tabOptions.some(t=>t.id==="vat")&&<TabsContent value="vat" className="mt-4"><Card><CardContent className="p-5 space-y-3"><p className="text-sm text-muted-foreground">Continue in the dedicated VAT workspace for the selected client.</p><Button onClick={()=>navigate(clientWorkspaceHref("/vat",client.id))}>Open VAT workspace <ArrowRight className="ml-2 h-4 w-4"/></Button></CardContent></Card></TabsContent>}

        {tabOptions.some(t=>t.id==="payroll")&&<TabsContent value="payroll" className="mt-4"><Card><CardContent className="p-5 space-y-3"><p className="text-sm text-muted-foreground">Continue in the dedicated payroll workspace for the selected client.</p><Button onClick={()=>navigate(clientWorkspaceHref("/payroll",client.id))}>Open payroll workspace <ArrowRight className="ml-2 h-4 w-4"/></Button></CardContent></Card></TabsContent>}

        {tabOptions.some(t=>t.id==="documents")&&<TabsContent value="documents" className="mt-4"><DocumentsTab clientId={id!} /></TabsContent>}

        {tabOptions.some(t=>t.id==="credentials")&&<TabsContent value="credentials" className="mt-4"><CredentialsTab clientId={id!} /></TabsContent>}
      </Tabs>
    </div>
  );
}
