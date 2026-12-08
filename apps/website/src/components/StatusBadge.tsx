import React from 'react';
import type { IntegrationStatus } from '@/data/integrations';

const STATUS_STYLES: Record<IntegrationStatus, string> = {
  Supported:
    'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  Beta:
    'border-[#C8B184]/40 bg-[#C8B184]/10 text-[#816934] dark:text-[#C8B184]',
  Planned:
    'border-[#B69B66]/40 bg-[#B69B66]/10 text-[#6D28D9] dark:text-[#C8B184]',
  Unavailable:
    'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
};

export function StatusBadge({ status }: { status: IntegrationStatus }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          status === 'Supported'
            ? 'bg-emerald-400'
            : status === 'Beta'
              ? 'bg-[#C8B184]'
              : status === 'Planned'
                ? 'bg-[#B69B66]'
                : 'bg-amber-400'
        }`}
      />
      {status}
    </span>
  );
}
