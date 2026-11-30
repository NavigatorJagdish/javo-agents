import { useId, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Modal } from '@javo/design-system';
import { apiRequest } from '../api/client';
import { errorText } from './SpeechStudio';

type Schedule = {
  workflow_id: string;
  name: string | null;
  generation: string;
  revision: number;
  due_at: string;
  cadence: 'once' | 'daily' | 'weekly';
  state: 'armed' | 'dispatched' | 'disarmed' | 'held';
  reason: string | null;
  last_execution_status: string | null;
};
type Review = {
  due_at: string; cadence: Schedule['cadence']; inputs: Record<string, unknown>;
  expected_generation: string | null; revision: number; fingerprint: string;
};
const scheduleKey = ['n8n-schedules'];
const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const states = { armed: 'Armed', dispatched: 'Dispatched', held: 'Review needed', disarmed: 'Disarmed' };
const intervals = { once: 'Once', daily: 'Every 24 hours', weekly: 'Every 7 days' };

function useSchedules() {
  return useQuery({
    queryKey: scheduleKey,
    queryFn: () => apiRequest<Schedule[]>('/api/workflows/n8n-schedules'),
    refetchInterval: query => query.state.data?.some(row => row.state === 'armed' ||
      ['queued', 'running'].includes(row.last_execution_status ?? '')) ? 15000 : false,
    retry: false,
  });
}

function Summary({ schedule }: {schedule: Schedule}) {
  return <div className="space-y-1 text-sm">
    {schedule.name && <p className="font-medium">{schedule.name}</p>}
    <p>{states[schedule.state]} · Revision {schedule.revision} · {intervals[schedule.cadence]}</p>
    <p>{schedule.state === 'armed' ? 'Next run' : 'Scheduled time'} {dates.format(new Date(schedule.due_at))}</p>
    {schedule.last_execution_status && <p>Last run {schedule.last_execution_status}</p>}
    {schedule.reason && <p>{schedule.reason}</p>}
  </div>;
}

export function N8nScheduleOverview() {
  const schedules = useSchedules();
  return <Card className="space-y-3">
    <h2 className="text-xl font-semibold">Local n8n schedules</h2>
    {schedules.isError && <p role="alert">Could not load schedules. <button className="underline" onClick={() => void schedules.refetch()}>Retry</button></p>}
    {schedules.isPending && <p role="status">Loading n8n schedules…</p>}
    {schedules.data?.length === 0 && <p className="text-sm">Arm a saved local n8n workflow from Workflows.</p>}
    {schedules.data?.map(schedule => <div key={schedule.workflow_id} className="border-t pt-2"><Summary schedule={schedule} /></div>)}
  </Card>;
}

export function N8nScheduleEditor({ workflow, runnerReady, dirty }: {
  workflow: { id: string; revision: number; fingerprint: string; execution_available: boolean };
  runnerReady: boolean;
  dirty: boolean;
}) {
  const schedules = useSchedules();
  const cache = useQueryClient();
  const existing = schedules.data?.find(item => item.workflow_id === workflow.id);
  const [date, setDate] = useState('');
  const [cadence, setCadence] = useState<Schedule['cadence']>('once');
  const [inputs, setInputs] = useState('{}');
  const inputsId = useId();
  const [notice, setNotice] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const mutation = useMutation({
    mutationFn: (plan: Review | null) => plan
      ? apiRequest(`/api/workflows/${workflow.id}/n8n-schedule`, {
          method: 'PUT',
          body: plan,
        })
      : apiRequest(`/api/workflows/${workflow.id}/n8n-schedule/disarm`, {
          method: 'POST', params: { generation: existing?.generation },
        }),
    onSuccess: () => {
      setReview(null);
      void cache.invalidateQueries({queryKey: scheduleKey});
    },
  });

  function prepare(event: FormEvent) {
    event.preventDefault();
    mutation.reset();
    setNotice('');
    const time = new Date(date);
    if (!Number.isFinite(time.getTime()) || time.getTime() <= Date.now()) {
      setNotice('Choose a future date and time.');
      return;
    }
    try {
      const data = JSON.parse(inputs);
      if (!data || Array.isArray(data) || typeof data !== 'object'
          || Object.values(data).some(value => !['string', 'number', 'boolean'].includes(typeof value))) {
        throw new Error('Flat object required');
      }
      setReview({
        due_at: time.toISOString(), cadence, inputs: data,
        expected_generation: existing?.generation ?? null, revision: workflow.revision, fingerprint: workflow.fingerprint,
      });
    } catch {
      setNotice('Enter a JSON object with text, numbers or booleans.');
    }
  }

  return <Card className="space-y-3">
    <h2 className="text-lg font-semibold">Schedule this n8n workflow</h2>
    {existing && <Summary schedule={existing} />}
    {existing && ['armed', 'dispatched'].includes(existing.state) && <Button size="sm" variant="secondary"
      disabled={mutation.isPending} onClick={() => mutation.mutate(null)}>Disarm schedule</Button>}
    <form onSubmit={prepare} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm">First run (local time)
        <input className="mt-1 block w-full rounded border bg-transparent p-2" type="datetime-local" value={date}
          onChange={event => setDate(event.target.value)} required />
      </label>
      <label className="text-sm">Repeat
        <select className="mt-1 block w-full rounded border bg-white p-2 dark:bg-slate-950" value={cadence}
          onChange={event => setCadence(event.target.value as Schedule['cadence'])}>
          <option value="once">Once</option><option value="daily">Every 24 hours</option><option value="weekly">Every 7 days</option>
        </select>
      </label>
      <div className="text-sm sm:col-span-2">
        <label htmlFor={inputsId}>Scheduled inputs (JSON)</label>
        <textarea id={inputsId} className="mt-1 block w-full rounded border bg-transparent p-2 font-mono" rows={2} value={inputs}
          onChange={event => setInputs(event.target.value)} />
      </div>
      <Button className="w-fit" size="sm" type="submit"
        disabled={dirty || !runnerReady || !workflow.execution_available || !schedules.isSuccess || mutation.isPending}>
        Review schedule
      </Button>
    </form>
    <p className="text-xs">Runs while Javo is open and automation is resumed. Changes to the saved workflow hold the schedule for another review.</p>
    {notice && <p role="alert">{notice}</p>}
    {schedules.isError && <p role="alert">Schedule data is unavailable. <button className="underline" onClick={() => void schedules.refetch()}>Retry</button></p>}
    {mutation.isError && !review && <p role="alert">{errorText(mutation.error)}</p>}
    <Modal open={!!review} onClose={() => { if (!mutation.isPending) setReview(null); }} title="Review n8n schedule">
      {review && <div className="space-y-3">
        <p>Run revision {review.revision} starting {dates.format(new Date(review.due_at))}. {intervals[review.cadence]}.</p>
        <pre className="whitespace-pre-wrap break-words text-sm">{JSON.stringify(review.inputs, null, 2)}</pre>
        {mutation.isError && <p role="alert">{errorText(mutation.error)}</p>}
        <Button disabled={mutation.isPending || dirty || review.revision !== workflow.revision}
          onClick={() => mutation.mutate(review)}>Arm reviewed schedule</Button>
      </div>}
    </Modal>
  </Card>;
}
