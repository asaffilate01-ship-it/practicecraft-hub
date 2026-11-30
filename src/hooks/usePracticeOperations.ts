import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useWorkspaceNavigation } from '@/hooks/useWorkspaceNavigation';
import { useClientContext } from '@/contexts/ClientContext';
import type { Operation } from '@/lib/practiceOperations';
import {exactTaskHref,clientWorkspaceHref} from '@/lib/clientWorkspaceNavigation';

export function usePracticeOperations() {
  const nav = useWorkspaceNavigation();
  const { tenantId, user, loading } = nav;
  const { selectedClientId } = useClientContext();
  const sources = { tasks: '/tasks', documents: '/documents/requests', accounts: '/review-centre', payroll: '/payroll', submissions: '/submissions' };
  const allowed = Object.entries(sources).filter(([, path]) => nav.hasWorkspace(path)).map(([module]) => module);
  return useQuery({
    queryKey: ['practice-operations', tenantId, user?.id, nav.access.role, selectedClientId, allowed.join(',')],
    enabled: !!tenantId && !!user && !loading && nav.access.staff,
    queryFn: async () => {
      const rows: Operation[] = [];
      const errors: string[] = [];
      const limited: string[] = [];
      const load = async (module: string) => {
        // Explicit tenant scope supplements existing table RLS. Do not fetch
        // financial amounts or submission payloads for this aggregate view.
        if (module === 'tasks') {
          let request = supabase.from('tasks').select('id,title,status,due_date,client_id').eq('tenant_id', tenantId!);
          if (selectedClientId) request = request.eq('client_id', selectedClientId);
          const { data, error } = await request.order('due_date').limit(500);
          if (error) throw error;
          if (data.length >= 500) limited.push(module);
          data.forEach(r => rows.push({ id: `task:${r.id}`, source: 'Tasks', title: r.title, status: r.status, dueDate: r.due_date, clientId: r.client_id, href: exactTaskHref(r.id,r.client_id) }));
        } else if (module === 'documents') {
          let request = supabase.from('document_requests').select('id,title,status,due_date,client_id').eq('tenant_id', tenantId!);
          if (selectedClientId) request = request.eq('client_id', selectedClientId);
          const { data, error } = await request.order('due_date').limit(500);
          if (error) throw error;
          if (data.length >= 500) limited.push(module);
          data.forEach(r => rows.push({ id: `document:${r.id}`, source: 'Documents', title: r.title, status: r.status, dueDate: r.due_date, clientId: r.client_id, href: clientWorkspaceHref('/documents/requests',r.client_id)+'&request='+encodeURIComponent(r.id) }));
        } else if (module === 'accounts') {
          let request = supabase.from('accounts_periods').select('id,period_end,status,filing_deadline,client_id').eq('tenant_id', tenantId!);
          if (selectedClientId) request = request.eq('client_id', selectedClientId);
          const { data, error } = await request.order('filing_deadline').limit(500);
          if (error) throw error;
          if (data.length >= 500) limited.push(module);
          data.forEach(r => rows.push({ id: `accounts:${r.id}`, source: 'Accounts', title: `Accounts to ${r.period_end}`, status: r.status, dueDate: r.filing_deadline, clientId: r.client_id, href: `/review-centre?client=${r.client_id}&period=${r.id}` }));
        } else if (module === 'payroll') {
          let request = supabase.from('pay_runs').select('id,status,pay_date,payroll_employers!inner(employer_name,client_id)').eq('tenant_id', tenantId!);
          if (selectedClientId) request = request.eq('payroll_employers.client_id', selectedClientId);
          const { data, error } = await request.order('pay_date', { ascending: false }).limit(500);
          if (error) throw error;
          if (data.length >= 500) limited.push(module);
          data.forEach(r => rows.push({ id: `payroll:${r.id}`, source: 'Payroll', title: `${r.payroll_employers.employer_name} payroll`, status: r.status, dueDate: r.pay_date, clientId: r.payroll_employers.client_id, href: `/payroll/runs/${r.id}` }));
        } else {
          let request = supabase.from('submission_jobs').select('id,submission_type,status,client_id').eq('tenant_id', tenantId!);
          if (selectedClientId) request = request.eq('client_id', selectedClientId);
          const { data, error } = await request.order('created_at', { ascending: false }).limit(500);
          if (error) throw error;
          if (data.length >= 500) limited.push(module);
          data.forEach(r => rows.push({ id: `submission:${r.id}`, source: 'Submissions', title: r.submission_type, status: r.status, dueDate: null, clientId: r.client_id, href: `/submissions/jobs/${r.id}` }));
        }
      };
      await Promise.all(allowed.map(async module => { try { await load(module); } catch { errors.push(module); } }));
      return { rows, errors: errors.sort(), limited: limited.sort() };
    },
    staleTime: 30000,
  });
}
