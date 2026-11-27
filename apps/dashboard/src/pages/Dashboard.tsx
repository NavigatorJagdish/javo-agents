import { useHealthQuery, useSystemQuery } from '../api/hooks';
import {WorkspaceConversation} from '../components/WorkspaceConversation';
export function Dashboard() {
  const health = useHealthQuery();
  const system = useSystemQuery();
  return <section className="space-y-6 text-slate-900 dark:text-slate-100">
    <WorkspaceConversation/>
    <details className="javo-runtime-details"><summary><h2 className="inline text-sm font-medium">Local runtime</h2></summary><div className="mt-4 space-y-4">
    {(health.isError || system.isError) && <p role="alert">Could not load runtime details. Check that Javo is running.</p>}
    <dl className="grid gap-3 grid-cols-2 sm:grid-cols-4">
      {[
        ['Runtime', health.data?.status ?? 'Unavailable'], ['Database', health.data?.database ?? 'Unavailable'],
        ['CPU', system.data ? system.data.cpu_percent + '%' : 'Unavailable'],
        ['RAM', system.data ? system.data.ram_percent + '%' : 'Unavailable'],
      ].map(([label, value]) => <div key={label}><dt className="text-sm text-slate-500">{label}</dt><dd className="text-lg font-semibold">{value}</dd></div>)}
    </dl>
    {system.data && <p className="text-sm text-slate-600 dark:text-slate-300">{Math.round(system.data.ram_total_mb / 1024)} GB RAM · {system.data.resource_profile.max_concurrent_agents} worker slots · {system.data.resource_profile.memory_headroom_mb} MB reserved</p>}
    </div></details>
  </section>;
}
