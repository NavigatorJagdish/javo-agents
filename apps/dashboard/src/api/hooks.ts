import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, apiRequest, type GoalCreateDto, type WorkflowDto } from './client';

// Errors must reach callers; a failed command is never replaced with demo success.
export function useHealthQuery() {
  return useQuery({ queryKey: ['health'], queryFn: apiClient.health.check, refetchInterval: 15000, retry: false });
}
type SystemInfo = {
  cpu_percent: number;
  ram_percent: number;
  ram_total_mb: number;
  resource_profile: {name: string; max_concurrent_agents: number; memory_headroom_mb: number; basis: string};
};
export function useSystemQuery() {
  return useQuery({ queryKey: ['system'], queryFn: () => apiRequest<SystemInfo>('/api/health/system'), refetchInterval: 15000, retry: false });
}
export function useAgentsQuery() {
  return useQuery({ queryKey: ['agents'], queryFn: apiClient.agents.list, retry: false, refetchInterval: 5000 });
}
export function useToggleAgentMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => apiClient.agents.toggle(id, enabled),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['agents'] }); },
  });
}
export function useRunAgentMutation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (id: string) => apiClient.agents.run(id),
    onSettled: () => { qc.invalidateQueries({ queryKey: ['agents'] }); } });
}
export function useGoalsQuery(offset = 0, enabled = true) {
  return useQuery({ queryKey: ['goals', offset], queryFn: () => apiClient.goals.list(offset), retry: false, enabled });
}
export function useCreateGoalMutation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (payload: GoalCreateDto) => apiClient.goals.create(payload),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['goals'] }); } });
}
export function useContentQuery() {
  return useQuery({ queryKey: ['content'], queryFn: apiClient.content.list, retry: false });
}
export function useSaveWorkflowMutation() {
  return useMutation({ mutationFn: (workflow: Partial<WorkflowDto>) => apiClient.workflows.save(workflow) });
}
export function useEmergencyStopMutation() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: apiClient.security.emergencyStop,
    onSuccess: () => { qc.invalidateQueries(); } });
}
