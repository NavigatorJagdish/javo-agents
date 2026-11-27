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

function download(filename: string, workflow: string, workflowId?: string) {
  const copy = workflow.replaceAll('http://127.0.0.1:8000', localEndpoint)
    .replaceAll('REPLACE_WITH_SAVED_JAVO_WORKFLOW_ID', workflowId ?? 'REPLACE_WITH_SAVED_JAVO_WORKFLOW_ID');
  const url = URL.createObjectURL(new Blob([copy], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function N8nWorkflowTemplates() {
  const [selectedId, setSelectedId] = useState('');
  const editor = useQuery({
    queryKey: ['n8n-editor-status'], queryFn: () => apiRequest<{reachable:boolean}>('/api/integrations/n8n-status'),
    enabled: false, retry: false,
  });
  const workflows = useQuery({
    queryKey: ['workflow-definitions', 'n8n'],
    queryFn: () => apiRequest<Array<{id:string; name:string; revision:number; execution_available:boolean}>>('/api/workflows/', {params:{limit:20}}),
    retry: false,
  });
  const choices = workflows.data?.filter(workflow => workflow.execution_available) ?? [];
  const selected = choices.find(workflow => workflow.id === selectedId && /^[a-f0-9-]{36}$/.test(workflow.id));

  return <section className="rounded-lg border border-[#dce2dd] bg-white dark:border-white/10 dark:bg-[#1b221e]">
    <div className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 border-b border-[#dce2dd] dark:border-white/10">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">n8n workflow templates</h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">Send a saved workflow to Javo for review and receive its result.</p>
      </div>
      <a className={integrationLink} href="http://localhost:5678/" target="_blank" rel="noreferrer noopener">Open local n8n</a>
    </div>
    <div className="space-y-4 px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="ghost" disabled={editor.isFetching} onClick={() => void editor.refetch()}>Check local n8n</Button>
        {editor.data && <p role="status" className="text-sm">{editor.data.reachable ? 'Local editor is responding.' : 'Local editor is unavailable. Start n8n on port 5678.'}</p>}
        {editor.isError && <p role="alert" className="text-sm">Could not check the local editor. Try again.</p>}
      </div>
      <label className="block text-sm">
        Saved workflow for n8n
        <select className="mt-1 block w-full rounded-md border p-2 bg-white dark:bg-[#141715]" value={selected?.id ?? ''} onChange={event => setSelectedId(event.target.value)}>
          <option value="">Select later in n8n</option>
          {choices.map(workflow => <option key={workflow.id} value={workflow.id}>{workflow.name} (revision {workflow.revision})</option>)}
        </select>
      </label>
      {workflows.isError && <p role="alert" className="text-sm">Could not load saved workflows. <button className={integrationLink} onClick={() => void workflows.refetch()}>Retry</button></p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="secondary" onClick={() => download('n8n-reviewed-drafting.json', reviewedWorkflow, selected?.id)}>Download reviewed n8n workflow</Button>
        <Link to="/integrations?client=n8n" className={integrationLink}>Set up n8n grant</Link>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Import and connect</summary>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>Import the workflow in n8n. Check the settings in <strong>Set brief</strong>.</li>
          <li>Use one HTTP Header Auth credential on the four HTTP Request nodes. Set the header to <code>Authorization</code> and the value to <code>Bearer</code> followed by the scoped Javo token.</li>
          <li>Run manually and open the <Link to="/approvals" className={integrationLink}>Review inbox</Link> in Javo. The schedule starts disabled.</li>
        </ol>
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => download('n8n-read-status.json', readStatus)}>Download n8n status check</Button>
      </details>
    </div>
  </section>;
}
