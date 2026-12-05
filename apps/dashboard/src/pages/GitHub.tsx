import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button, Card } from '@javo/design-system';
import { apiRequest } from '../api/client';

const repository = 'https://github.com/NavigatorJagdish/javo-agents';

export function GitHub() {
  const runtime = useQuery({
    queryKey: ['runtime-settings'],
    queryFn: () => apiRequest<{app_version: string}>('/api/settings/'),
    retry: false,
  });
  return <section className="space-y-5">
    <h1 className="text-3xl font-bold">GitHub &amp; releases</h1>
    <Card className="space-y-3">
      <h2 className="text-xl font-semibold">Javo Agents</h2>
      {runtime.isPending && <p role="status">Checking runtime version…</p>}
      {runtime.data && <p>Local runtime version {runtime.data.app_version}</p>}
      {runtime.isError && <p role="alert">Runtime version unavailable. <Button size="sm" variant="secondary" onClick={() => void runtime.refetch()}>Retry</Button></p>}
      <div className="flex flex-wrap gap-4">
        <a className="underline" href={repository} target="_blank" rel="noreferrer noopener">Open private source repository</a>
        <a className="underline" href={repository + '/releases'} target="_blank" rel="noreferrer noopener">View releases on GitHub</a>
        <Link className="underline" to="/integrations">Open reviewed integration catalog</Link>
      </div>
    </Card>
  </section>;
}
