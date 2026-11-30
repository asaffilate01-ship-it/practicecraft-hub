import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PensionWorkbench from '@/pages/PensionWorkbench';
const state=vi.hoisted(()=>({allowed:true,client:'client-a',error:false,queries:[] as Array<{queryKey:unknown[];enabled:boolean;queryFn:()=>Promise<unknown>}>,calls:[] as Array<[string,string,unknown]>,refresh:vi.fn()}));
vi.mock('@/hooks/useWorkspaceNavigation',()=>({useWorkspaceNavigation:()=>({tenantId:'practice-a',user:{id:'staff-a'},loading:false,access:{role:'firm_owner'},hasWorkspace:()=>state.allowed})}));
vi.mock('@/contexts/ClientContext',()=>({useClientContext:()=>({selectedClientId:state.client,selectedClientName:'Selected client'})}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:(table:string)=>{
  const response={data:[],error:null,count:0};
  const request={select:()=>request,eq:(field:string,value:unknown)=>{state.calls.push([table,field,value]);return request;},order:()=>request,limit:async()=>response,then:(resolve:(value:typeof response)=>unknown)=>Promise.resolve(response).then(resolve)};
  return request;
}}}));
vi.mock('@tanstack/react-query',()=>({useQuery:(options:typeof state.queries[number])=>{
  state.queries.push(options);
  const contribution=options.queryKey[0]==='pension-contributions';
  return {data:contribution?{rows:[{id:'c',period:'2026-10',status:'submitted',total_contribution_pence:10000,employee_contribution_pence:6000,employer_contribution_pence:4000,qualifying_earnings_pence:120000}],count:51}:[],isError:state.error,isPending:false,isFetching:false,refetch:state.refresh};
}}));
afterEach(()=>{cleanup();state.allowed=true;state.client='client-a';state.error=false;state.queries=[];state.calls=[];state.refresh.mockClear();});
describe('pension record review',()=>{
  it('discloses partial contributions and does not imply payment or provider acceptance',()=>{
    render(<MemoryRouter><PensionWorkbench/></MemoryRouter>);
    expect(screen.getByText('Loaded contributions')).toBeInTheDocument();
    expect(screen.getByText('£100.00')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Contributions'}));
    expect(screen.getByText(/Showing 1 of 51 recorded contributions/)).toBeInTheDocument();
    expect(screen.getByText('Recorded: submitted')).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Add Scheme'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Refresh records'}));
    expect(state.refresh).toHaveBeenCalledTimes(3);
  });
  it('uses staff, practice and selected-client scope in all queries',async()=>{
    render(<MemoryRouter><PensionWorkbench/></MemoryRouter>);
    expect(state.queries).toHaveLength(3);
    for(const query of state.queries){
      expect(query.queryKey.slice(1)).toEqual(['practice-a','staff-a','firm_owner','client-a',true]);
      await query.queryFn();
    }
    expect(state.calls).toContainEqual(['pension_schemes','client_id','client-a']);
    expect(state.calls).toContainEqual(['pension_enrolments','pension_schemes.client_id','client-a']);
    expect(state.calls).toContainEqual(['pension_contributions','pension_schemes.tenant_id','practice-a']);
    expect(state.calls).toContainEqual(['pension_contributions','pension_schemes.client_id','client-a']);
  });
  it('hides cached financial totals on failure',()=>{
    state.error=true;
    render(<MemoryRouter><PensionWorkbench/></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent('could not be loaded completely');
    expect(screen.queryByText('£100.00')).not.toBeInTheDocument();
  });
  it('denies unentitled access and disables all queries',()=>{
    state.allowed=false;
    render(<MemoryRouter><PensionWorkbench/></MemoryRouter>);
    expect(state.queries.every(q=>!q.enabled)).toBe(true);
    expect(screen.getByRole('alert')).toHaveTextContent('access unavailable');
  });
});
