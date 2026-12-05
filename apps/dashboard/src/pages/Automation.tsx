import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card } from '@javo/design-system';
import { N8nWorkflowTemplates, SocialConnectionsPanel } from '../components/WorkflowConnections';
import { N8nScheduleOverview } from '../components/N8nSchedules';
import { apiRequest } from '../api/client';

type Timer = { schedule_id: string; mode: 'mock' | 'live'; state: string; due_at: string; reason: string | null };

export function Automation() {
  const timers = useQuery({
    queryKey: ['content-timers'],
    queryFn: () => apiRequest<Timer[]>('/api/content/timers'),
    retry: false,
    refetchInterval: 5000,
  });

  return <section className="min-w-0 space-y-5">
    <h1 className="text-3xl font-bold">Automation</h1>
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <N8nWorkflowTemplates />
      <SocialConnectionsPanel />
    </div>
    <N8nScheduleOverview />
    <Card className="space-y-3">
      <h2 className="text-xl font-semibold">Publication timers</h2>
      {timers.isPending && <p role="status">Loading saved timers…</p>}
      {timers.isError && <p role="alert">Could not load timers. <button className="underline" onClick={() => void timers.refetch()}>Retry</button></p>}
      {timers.data?.length === 0 && <p>No publication timers yet. Save a schedule in Content, review it, then arm its timer.</p>}
      {timers.data?.map(timer => <div key={timer.schedule_id} className="border-t pt-2">
        <p>{timer.mode === 'live' ? 'Official API publication' : 'Simulation'} · {timer.state} · {new Date(timer.due_at).toLocaleString()}</p>
        {timer.reason && <p className="text-sm">{timer.reason}</p>}
      </div>)}
      <div className="flex flex-wrap gap-4 text-sm underline underline-offset-4">
        <Link to="/content">Manage schedules and receipts</Link>
      </div>
    </Card>
  </section>;
}
