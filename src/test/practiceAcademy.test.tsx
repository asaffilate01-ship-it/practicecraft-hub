import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PracticeAcademy from '@/pages/PracticeAcademy';
const state=vi.hoisted(()=>({staff:true,allowed:true}));
vi.mock('@/hooks/useWorkspaceNavigation',()=>({useWorkspaceNavigation:()=>({loading:false,access:{staff:state.staff},hasWorkspace:()=>state.allowed})}));
afterEach(()=>{cleanup();state.staff=true;state.allowed=true;});
describe('practice academy',()=>{
  it('updates session knowledge checks and opens authorised workspace',()=>{
    render(<MemoryRouter><PracticeAcademy/></MemoryRouter>);
    fireEvent.click(screen.getByRole('radio',{name:'Check the original and resolve the discrepancy'}));
    expect(screen.getByText('1 of 4 knowledge checks correct in this session')).toBeInTheDocument();
    expect(screen.getByRole('link',{name:'Open practice workspace'})).toHaveAttribute('href','/receipt-reviews');
    fireEvent.click(screen.getByRole('button',{name:/Independent accounts review/}));
    expect(screen.getByRole('heading',{name:'Independent accounts review'})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio',{name:'The preparer using the same identity'}));
    expect(screen.getByText('Try again.')).toBeInTheDocument();
    expect(screen.getByText('1 of 4 knowledge checks correct in this session')).toBeInTheDocument();
  });
  it('hides unavailable module links',()=>{
    state.allowed=false;
    render(<MemoryRouter><PracticeAcademy/></MemoryRouter>);
    expect(screen.queryByRole('link',{name:'Open practice workspace'})).not.toBeInTheDocument();
  });
  it('denies nonstaff identities',()=>{
    state.staff=false;
    render(<MemoryRouter><PracticeAcademy/></MemoryRouter>);
    expect(screen.getByRole('alert')).toHaveTextContent('Staff workspace access required');
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
