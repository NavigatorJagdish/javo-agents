import type { Metadata } from 'next';
import { PageHeader } from '@/components/PageHeader';
import { AgentsExplorer } from '@/components/AgentsExplorer';

export const metadata: Metadata = {
  title: 'Agent Catalog',
  description:
    'Explore the supported specialists and proposed agent roles in Javo Agents. The catalog is not a list of enabled agents.',
};

export default function AgentsPage() {
  return (
    <div>
      <PageHeader
        badge="Supported specialists and roadmap roles"
        title="Meet Your Local-First"
        highlight="AI Agent Team"
        subtitle="The catalog describes intended roles. Only a subset executes in the Windows preview; a listed role is not an enabled agent."
      />
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <AgentsExplorer />
      </section>
    </div>
  );
}
