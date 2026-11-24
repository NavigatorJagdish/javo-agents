import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { BrainCircuit } from 'lucide-react';
import { apiRequest } from '../../api/client';
import { ProviderEditor, type ProviderInfo } from '../../components/ProviderEditor';
import { GeminiTestSetup } from '../../components/GeminiTestSetup';
import {CloudActivation} from '../../components/CloudActivation';
import { SetupStepCard } from './SetupStepCard';

export const AISetup: React.FC = () => {
  const providers = useQuery({ queryKey: ['runtime-providers'], queryFn: () => apiRequest<ProviderInfo[]>('/api/settings/ai-providers'), retry: false });
  const storage = useQuery({ queryKey: ['provider-storage'], queryFn: () => apiRequest<{ available: boolean }>('/api/settings/provider-storage'), retry: false });

  return <SetupStepCard title="AI provider setup" subtitle="Connect OpenAI or Gemini. No Ollama model download is required." icon={<BrainCircuit className="h-6 w-6" />} prevPath="/setup/hardware" nextPath="/setup/folder">
    {providers.isPending && <p>Loading saved configuration…</p>}
    {(providers.isError || storage.isError) && <p role="alert">Saved configuration is unavailable. Check the runtime or recover its original encryption key.</p>}
    {storage.data?.available === false && <p role="alert">Encrypted storage is locked or unavailable. Configuration changes are disabled.</p>}
    {providers.data?.filter(p=>p.name!=='ollama').map(p=><ProviderEditor key={p.name} provider={p} available={storage.data?.available===true} onSaved={async()=>{await providers.refetch();}}/>)}
    <GeminiTestSetup/>
    <CloudActivation/>
    <p className="text-sm">Use Gemini Free Tier test for a free project. For paid API usage, configure limits and enable API activation.</p>
    <Link to="/settings" className="text-cyan-600 dark:text-cyan-300 underline">Open all provider settings</Link>
  </SetupStepCard>;
};
