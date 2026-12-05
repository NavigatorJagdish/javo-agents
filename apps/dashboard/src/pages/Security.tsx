import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Modal } from '@javo/design-system';
import { apiRequest } from '../api/client';

type Device = {id: string; device_name: string; device_type: string; platform: string | null};
type Runtime = {paused: boolean; emergency_stopped: boolean};

export function Security() {
  const query = useQueryClient();
  const [action, setAction] = useState<'stop' | 'resume' | Device | null>(null);
  const runtime = useQuery({
    queryKey: ['runtime-control'],
    queryFn: () => apiRequest<Runtime>('/api/security/autopilot-status'),
    retry: false,
    refetchInterval: 5000,
  });
  const devices = useQuery({
    queryKey: ['paired-devices'],
    queryFn: () => apiRequest<Device[]>('/api/devices/'),
    retry: false,
    staleTime: 0,
  });
  const vault = useQuery({
    queryKey: ['provider-storage'],
    queryFn: () => apiRequest<{available: boolean; protection: string}>('/api/settings/provider-storage'),
    retry: false,
  });
  const change = useMutation({
    mutationFn: async (operation: 'stop' | 'resume' | Device) => {
      if (typeof operation === 'object') {
        await apiRequest('/api/devices/' + encodeURIComponent(operation.id), {method:'DELETE'});
        return;
      }
      await apiRequest('/api/security/' + (operation === 'stop' ? 'emergency-stop' : 'resume'), {method:'POST'});
    },
    onSuccess: async () => {
      await Promise.all([
        query.invalidateQueries({queryKey: ['runtime-control']}),
        query.invalidateQueries({queryKey: ['paired-devices']}),
      ]);
      setAction(null);
    },
  });

  function confirm(operation: 'stop' | 'resume' | Device) {
    change.reset();
    setAction(operation);
  }

  return <section className="space-y-5">
    <h1 className="text-3xl font-bold">Security &amp; Privacy Firewall</h1>
    <Card className="space-y-3">
      <h2 className="text-xl font-semibold">Runtime controls</h2>
      {runtime.data && <p>{runtime.data.emergency_stopped ? 'Emergency stop active' : runtime.data.paused ? 'Automation paused' : 'Automation running'}</p>}
      {runtime.isPending && <p role="status">Checking runtime controls…</p>}
      {runtime.isError && <p role="alert">Runtime controls unavailable.</p>}
      <Button disabled={!runtime.data || change.isPending} variant={runtime.data?.emergency_stopped ? 'primary' : 'danger'} onClick={() => confirm(runtime.data?.emergency_stopped ? 'resume' : 'stop')}>
        {runtime.data?.emergency_stopped ? 'Resume automation' : 'Emergency stop runtime'}
      </Button>
      <p className="text-sm">Supported AI requests go through the privacy firewall before text is sent to the selected provider.</p>
    </Card>
    <Card className="space-y-3">
      <h2 className="text-xl font-semibold">Provider credential storage</h2>
      {vault.isPending && <p role="status">Checking storage…</p>}
      <p>{vault.data ? (vault.data.available ? vault.data.protection : 'Storage unavailable or locked') : vault.isError ? 'Storage status unavailable' : ''}</p>
    </Card>
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">Saved device pairing records</h2>
        <Button size="sm" variant="secondary" disabled={devices.isFetching} onClick={() => void devices.refetch()}>Refresh devices</Button>
      </div>
      {devices.isPending && <p role="status">Loading saved devices…</p>}
      {devices.isError && <p role="alert">Could not load saved devices.</p>}
      {devices.data?.length === 0 && <p>No saved device pairing records.</p>}
      {devices.data?.map(device => <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2" key={device.id}>
        <div><p className="break-all">{device.device_name}</p><p className="text-sm">{device.device_type}{device.platform ? ` · ${device.platform}` : ''}</p></div>
        <Button size="sm" variant="secondary" onClick={() => confirm(device)}>Remove device record</Button>
      </div>)}
    </Card>
    <Modal open={action !== null} onClose={() => {if (!change.isPending) setAction(null);}} title="Confirm security action">
      {action && <div className="space-y-3">
        <p>{typeof action === 'object' ? `Remove the saved pairing record for ${action.device_name}?` :
          action === 'resume' ? 'Resume local automation and allow eligible queued work to run?' :
          'Pause the runtime and cancel supported local work? Check any remote request already sent.'}</p>
        {change.isError && <p role="alert">The runtime did not confirm the requested action.</p>}
        <Button disabled={change.isPending} variant="danger" onClick={() => change.mutate(action)}>Confirm action</Button>
      </div>}
    </Modal>
  </section>;
}
