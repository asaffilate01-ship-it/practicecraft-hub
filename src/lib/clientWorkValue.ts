import {invoiceReport,timeReport} from "./practiceReporting";
type Invoice=Parameters<typeof invoiceReport>[0][number]&{client_id:string|null};
type Time=Parameters<typeof timeReport>[0][number]&{client_id:string|null;status:string};
type Client={id:string;legal_name:string};

/** Comparison of recorded fees and time, not allocation, profit or accounting WIP. */
export function clientWorkValue(invoices:readonly Invoice[],entries:readonly Time[],clients:readonly Client[],today:string){
  const names=new Map(clients.map(c=>[c.id,c.legal_name]));
  const groups=new Map<string|null,{invoices:Invoice[];entries:Time[]}>();
  const group=(id:string|null)=>{
    if(id!==null&&!names.has(id))throw new Error("Authorised client record missing");
    let value=groups.get(id);
    if(!value){value={invoices:[],entries:[]};groups.set(id,value);}
    return value;
  };
  for(const row of invoices)group(row.client_id).invoices.push(row);
  for(const row of entries)group(row.client_id).entries.push(row);
  const result=Array.from(groups,([clientId,rows])=>{
    const fees=invoiceReport(rows.invoices,today);
    const all=timeReport(rows.entries);
    const draft=timeReport(rows.entries.filter(r=>r.status==="draft"));
    const approved=timeReport(rows.entries.filter(r=>r.status==="approved"));
    const other=timeReport(rows.entries.filter(r=>!["draft","approved"].includes(r.status)));
    return {clientId,name:clientId===null?"Unassigned / internal":names.get(clientId)!,fees,all,draft,approved,other,entryCount:rows.entries.length};
  });
  return result.sort((a,b)=>b.approved.recordedValuePence-a.approved.recordedValuePence||a.name.localeCompare(b.name));
}
