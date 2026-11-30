import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePracticeOperations } from '@/hooks/usePracticeOperations';
const state=vi.hoisted(()=>({
  allowed:['/tasks','/payroll'], client:'client-a' as string|null, staff:true,
  calls:[] as Array<{table:string;field:string;value:unknown}>,
  tables:[] as string[], count:0,
}));
vi.mock('@/hooks/useWorkspaceNavigation',()=>({useWorkspaceNavigation:()=>({
  tenantId:'practice-a',user:{id:'staff-a'},loading:false,access:{role:'firm_owner',staff:state.staff},hasWorkspace:(path:string)=>state.allowed.includes(path)
})}));
vi.mock('@/contexts/ClientContext',()=>({useClientContext:()=>({selectedClientId:state.client})}));
vi.mock('@tanstack/react-query',()=>({useQuery:(options:unknown)=>options}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
  state.tables.push(table);
  const request={
    select:()=>request,
    eq:(field:string,value:unknown)=>{state.calls.push({table,field,value});return request;},
    order:()=>request,
    limit:async()=>({error:null,data:table==='tasks'?Array.from({length:state.count},(_,i)=>({id:String(i),title:'Task',status:'open',due_date:null,client_id:state.client})):[]}),
  };
  return request;
}}}));
type Options={queryKey:unknown[];enabled:boolean;queryFn:()=>Promise<{rows:unknown[];errors:string[];limited:string[]}>};
const options=()=>usePracticeOperations() as unknown as Options;
afterEach(()=>{state.allowed=['/tasks','/payroll'];state.client='client-a';state.staff=true;state.calls=[];state.tables=[];state.count=0;});
describe('scoped practice operations',()=>{
  it('queries only entitled workspaces and filters client at the database query',async()=>{
    const query=options();
    expect(query.queryKey).toEqual(['practice-operations','practice-a','staff-a','firm_owner','client-a','tasks,payroll']);
    await query.queryFn();
    expect(state.tables).toEqual(['tasks','pay_runs']);
    expect(state.calls).toContainEqual({table:'tasks',field:'client_id',value:'client-a'});
    expect(state.calls).toContainEqual({table:'pay_runs',field:'payroll_employers.client_id',value:'client-a'});
    expect(state.calls.filter(call=>call.field==='tenant_id')).toHaveLength(2);
  });
  it('keeps whole-practice mode separately cached and marks capped sources',async()=>{
    state.client=null;state.allowed=['/tasks'];state.count=500;
    const query=options();
    expect(query.queryKey).toContain(null);
    const result=await query.queryFn();
    expect(result.rows).toHaveLength(500);
    expect(result.limited).toEqual(['tasks']);
    expect(state.calls).toEqual([{table:'tasks',field:'tenant_id',value:'practice-a'}]);
  });
  it('disables the query for nonstaff identities',()=>{
    state.staff=false;
    expect(options().enabled).toBe(false);
  });
});
