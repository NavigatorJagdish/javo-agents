import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Chip } from '@javo/design-system';
import { apiRequest, type AccountDto } from '../api/client';

type Metric = {
  id: string;
  account_id: string | null;
  name: string;
  category: string;
  value: number;
  unit: string | null;
  recorded_at: string;
};

const ranges = [7, 30, 90];

export function Analytics() {
  const [days, setDays] = useState(7);
  const [account, setAccount] = useState('');
  const accounts = useQuery({
    queryKey: ['saved-accounts', 0],
    queryFn: () => apiRequest<AccountDto[]>('/api/accounts/'),
    retry: false,
  });
  const metrics = useQuery({
    queryKey: ['analytics-metrics', days, account],
    queryFn: () => apiRequest<Metric[]>('/api/analytics/metrics', {
      params: {
        start_date: new Date(Date.now() - days * 86400000).toISOString(),
        account_id: account || undefined,
        limit: 100,
      },
    }),
    retry: false,
  });
  const accountLabels = new Map(
    accounts.data?.map(item => [item.id, `${item.display_name || item.username} · ${item.platform}`]),
  );

  return <section className="space-y-5">
    <h1 className="text-3xl font-bold">Cross-Platform Analytics</h1>
    <p className="text-sm">Review metrics recorded in this workspace.</p>
    <div className="flex flex-wrap gap-2">
      {ranges.map(range => <Chip key={range} label={`${range} days`} selected={range === days} onClick={() => setDays(range)} />)}
    </div>
    <Card className="space-y-3">
      <label className="block text-sm">Account
        <select className="ml-2 rounded border bg-transparent p-2" value={account} onChange={event => setAccount(event.target.value)}>
          <option value="">All saved metrics</option>
          {Array.from(accountLabels, ([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      {accounts.isError && <p role="alert">Account filters could not be loaded.</p>}
      {metrics.isPending && <p role="status">Loading recorded metrics…</p>}
      {metrics.isError && <p role="alert">Metrics could not be loaded. <Button size="sm" variant="secondary" onClick={() => void metrics.refetch()}>Retry</Button></p>}
      {metrics.data?.length === 0 && <p>No recorded metrics for this period.</p>}
      {!!metrics.data?.length && <>
        <p className="text-sm">Showing the latest {metrics.data.length} recorded metrics.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr><th className="p-2 text-left">Metric</th><th className="p-2 text-left">Account</th><th className="p-2 text-left">Category</th><th className="p-2 text-left">Value</th><th className="p-2 text-left">Recorded</th></tr></thead>
            <tbody>{metrics.data.map(metric => <tr className="border-t" key={metric.id}>
              <td className="p-2">{metric.name}</td>
              <td className="p-2">{metric.account_id ? (accountLabels.get(metric.account_id) ?? 'Account details unavailable') : 'Workspace'}</td>
              <td className="p-2">{metric.category}</td>
              <td className="p-2">{metric.value.toLocaleString()} {metric.unit}</td>
              <td className="p-2">{new Date(metric.recorded_at).toLocaleString()}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </Card>
  </section>;
}
