import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';

const state = vi.hoisted(() => ({
  paths: ['/', '/clients', '/tasks', '/review-centre', '/accounts', '/academy'],
  features: { clients: true, tasks: true, accounts: true },
}));
vi.mock('@/hooks/useWorkspaceNavigation', () => ({
  useWorkspaceNavigation: () => ({
    access: { can: () => true, role: 'firm_owner', features: state.features },
    workspaces: state.paths.map(url => ({ url })),
    hasWorkspace: (path: string) => state.paths.includes(path),
  }),
}));
afterEach(() => {
  cleanup();
  state.paths = ['/', '/clients', '/tasks', '/review-centre', '/accounts', '/academy'];
  state.features = { clients: true, tasks: true, accounts: true };
});
describe('mobile and tablet workspace navigation', () => {
  it('opens the shared drawer from More and reports its expanded state', () => {
    const onMore = vi.fn();
    const { rerender } = render(<MemoryRouter initialEntries={['/academy']}><MobileBottomNav onMore={onMore} /></MemoryRouter>);
    const more = screen.getByRole('button', { name: 'More workspaces' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    expect(more).toHaveClass('bg-accent');
    expect(screen.getByRole('navigation', {name:'Primary navigation'})).toHaveClass('lg:hidden');
    fireEvent.click(more);
    expect(onMore).toHaveBeenCalledOnce();
    rerender(<MemoryRouter><MobileBottomNav onMore={onMore} moreOpen /></MemoryRouter>);
    expect(screen.getByRole('button', {name:'More workspaces'})).toHaveAttribute('aria-expanded', 'true');
  });
  it('keeps the exact current shortcut selected for nested client routes', () => {
    render(<MemoryRouter initialEntries={['/clients/example']}><MobileBottomNav onMore={()=>{}} /></MemoryRouter>);
    expect(screen.getByRole('link', {name:'Clients'})).toHaveAttribute('aria-current','page');
    expect(screen.getByRole('button', {name:'More workspaces'})).not.toHaveClass('bg-accent');
  });
  it('does not expose shortcuts absent from the authorised catalogue', () => {
    state.paths = ['/'];
    render(<MemoryRouter><MobileBottomNav onMore={()=>{}} /></MemoryRouter>);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.queryByRole('link',{name:'Accounts'})).not.toBeInTheDocument();
  });
  it('renders no navigation when staff has no authorised workspace', () => {
    state.paths = [];
    render(<MemoryRouter><MobileBottomNav onMore={()=>{}} /></MemoryRouter>);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});
