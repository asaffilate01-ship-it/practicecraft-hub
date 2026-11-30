import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import IntegrationsHub from '@/pages/IntegrationsHub';
const state=vi.hoisted(()=>({allowed:['/practice/integrations','/bank-feeds','/billing'],error:false,refresh:vi.fn(),key:[] as unknown[],enabled:false}));
vi.mock('@/hooks/useWorkspaceNavigation',()=>({useWorkspaceNavigation:()=>({tenantId:'practice-a',user:{id:'staff-a'},loading:false,hasWorkspace:(path:string)=>state.allowed.includes(path)})}));
vi.mock('@/components/intelligence/FactoryConnectionPanel',()=>({FactoryConnectionPanel:()=>null}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{}}));
vi.mock('@tanstack/react-query',()=>({useQuery:(options:{queryKey:unknown[],enabled:boolean})=>{state.key=options.queryKey;state.enabled=options.enabled;return {isError:state.error,isPending:false,isFetching:false,refetch:state.refresh,data:[{provider:'open_banking',status:'connected',checked_at:'2026-11-29T09:00:00Z'}]};}}));
afterEach(()=>{cleanup();state.allowed=['/practice/integrations','/bank-feeds','/billing'];state.error=false;state.refresh.mockClear();});
describe('integration readiness',()=>{
  it('links to authorised bank and billing workflows without promising live connectivity',()=>{
    render(<MemoryRouter><IntegrationsHub/></MemoryRouter>);
    expect(screen.getByRole('link',{name:'Open bank feeds'})).toHaveAttribute('href','/bank-feeds');
    expect(screen.getByRole('link',{name:'Open billing workspace'})).toHaveAttribute('href','/billing');
    expect(screen.getByText('Recorded connected')).toBeInTheDocument();
    expect(screen.getByText('Manual / sandbox only')).toBeInTheDocument();
    expect(screen.getByText('Setup unavailable here')).toBeInTheDocument();
    expect(screen.queryByRole('link',{name:'Open HMRC setup'})).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:'Configure'})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Refresh recorded checks'}));
    expect(state.refresh).toHaveBeenCalledOnce();
    expect(state.key).toEqual(['integration-health','practice-a','staff-a',true]);
  });
  it('does not show a cached positive connection when a refresh fails',()=>{
    state.error=true;
    render(<MemoryRouter><IntegrationsHub/></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent('Connection status is unknown');
    expect(screen.queryByText('Recorded connected')).not.toBeInTheDocument();
  });
  it('denies unentitled access and disables the query',()=>{
    state.allowed=[];
    render(<MemoryRouter><IntegrationsHub/></MemoryRouter>);
    expect(state.enabled).toBe(false);
    expect(screen.getByRole('alert')).toHaveTextContent('Integration workspace access required');
    expect(screen.queryByRole('link',{name:'Open bank feeds'})).not.toBeInTheDocument();
  });
});
