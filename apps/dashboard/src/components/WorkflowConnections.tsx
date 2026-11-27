import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button, Card, Modal } from '@javo/design-system';
import { API_BASE_URL, apiRequest, type AccountDto } from '../api/client';
import { SocialApiConnection } from './SocialApiConnection';
import reviewedWorkflow from '../../../../integrations/n8n-reviewed-drafting.json?raw';
import readStatus from '../../../../integrations/n8n-read-status.json?raw';

const platforms = ['facebook', 'instagram', 'youtube'];
const integrationLink = 'text-sm font-medium underline underline-offset-4';

export function useOfficialAccounts(enabled = true) {
  return useQuery({
    queryKey: ['saved-accounts', 'official-picker'],
    queryFn: async () => {
      const pages = await Promise.all(platforms.map(platform =>
        apiRequest<AccountDto[]>('/api/accounts/', { params: { platform, limit: 50 } }),
      ));
      return pages.flat();
    },
    enabled,
    retry: false,
  });
}

export function SocialConnectionsPanel() {
  const accounts = useOfficialAccounts();
  const cache = useQueryClient();
  const [active, setActive] = useState<AccountDto | null>(null);

  return <Card className="space-y-3">
    <h2 className="text-xl font-semibold">Social API connections</h2>
    <p className="text-sm">Use officially connected accounts for posting-time workflows and reviewed publishing.</p>
    {accounts.isPending && <p role="status">Loading saved accounts…</p>}
    {accounts.isError && <p role="alert">Could not load social accounts. <button className={integrationLink} onClick={() => void accounts.refetch()}>Retry</button></p>}
    {accounts.data?.length === 0 && <p className="text-sm">Add a Facebook Page, Instagram Professional account or YouTube channel in Accounts.</p>}
    {accounts.data?.map(account => <div className="flex items-center justify-between flex-wrap gap-2 border-t pt-2" key={account.id}>
      <div><p className="break-all">{account.display_name || account.username}</p>
        <p className="text-sm capitalize">{account.platform} · {account.connection_verified ? 'Saved verified grant' : 'Setup needed'}</p></div>
      <Button size="sm" variant="secondary" onClick={() => setActive(account)}>{account.connection_verified ? 'Check social API' : 'Connect social API'}</Button>
    </div>)}
    <Link to="/accounts" className={integrationLink}>Manage accounts and developer apps</Link>
    {active && <Modal open onClose={() => setActive(null)} title="Official social API connection">
      <SocialApiConnection key={active.id} account={active} onConnected={() => cache.invalidateQueries({ queryKey: ['saved-accounts'] })} />
    </Modal>}
  </Card>;
}

const localEndpoint = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API_BASE_URL)
  ? API_BASE_URL
  : 'http://127.0.0.1:8000';

function download(filename: string, workflow: string) {
  const copy = workflow.replaceAll('http://127.0.0.1:8000', localEndpoint);
  const url = URL.createObjectURL(new Blob([copy], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function N8nWorkflowTemplates() {
  return <Card className="space-y-3">
    <h2 className="text-xl font-semibold">n8n workflow templates</h2>
    <p className="text-sm">Import the JSON in your separate n8n instance. The review flow reads the saved Javo revision, submits it for owner review, waits, and returns the actual result.</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" onClick={() => download('n8n-reviewed-drafting.json', reviewedWorkflow)}>Download reviewed n8n workflow</Button>
      <Button size="sm" variant="secondary" onClick={() => download('n8n-read-status.json', readStatus)}>Download n8n status check</Button>
    </div>
    <p className="text-sm">The download uses Javo’s local address <code className="break-all">{localEndpoint}</code>. Use the n8n client grant in HTTP Header Auth with the Authorization header and Bearer token. The schedule trigger starts disabled.</p>
    <div className="flex flex-wrap gap-3">
      <Link to="/integrations?client=n8n" className={integrationLink}>Set up n8n grant</Link>
      <Link to="/approvals" className={integrationLink}>Open Review inbox</Link>
    </div>
  </Card>;
}
