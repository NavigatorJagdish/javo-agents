import type { Metadata } from 'next';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { InteractiveWorkflowDemo } from '@/components/InteractiveWorkflowDemo';

export const metadata: Metadata = {
  title: 'Workflow Automation',
  description:
    'Explore revisioned local workflows, supported node types, owner review and a browser-only demo.',
};

const NODE_TYPES = [
  { name: 'Manual trigger', group: 'Entry', desc: 'Start a saved graph with reviewed input.' },
  { name: 'AI prompt', group: 'Drafting', desc: 'Draft text through a supported configured model.' },
  { name: 'Condition', group: 'Logic', desc: 'Choose a branch from saved data, not from executable code.' },
  { name: 'Delay', group: 'Flow', desc: 'Wait within the supported local runtime limits.' },
  { name: 'Check social connection', group: 'Read-only', desc: 'Verify the saved account grant. Does not publish.' },
  { name: 'Suggest posting time', group: 'Read-only', desc: 'Return a suggested slot for review; does not arm it.' },
  { name: 'Approval', group: 'Owner review', desc: 'Pause at a saved checkpoint and let the owner decide.' },
  { name: 'End', group: 'Flow', desc: 'Finish the run and keep the result in its history.' },
];

export default function WorkflowsPage() {
  return (
    <div>
      <PageHeader
        badge="Reviewed local workflows"
        title="Workflow"
        highlight="Automation"
        subtitle="Build a graph with supported steps, save its revision and inspect actual output at review. Timed social publishing is configured separately in Content."
      >
        <Link href="/features" className="btn-primary">
          Read the feature guide
        </Link>
        <Link href="/agents" className="btn-secondary">
          Explore the agent catalog
        </Link>
      </PageHeader>

      <section className="mx-auto max-w-7xl space-y-12 px-4 py-14 sm:px-6 lg:px-8">
        <InteractiveWorkflowDemo />

        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Supported local workflow steps
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#F4F1EA]/80">
            This is the supported local path. Not every concept in the editor can execute, and the web example never publishes.
          </p>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {NODE_TYPES.map((node) => (
              <div key={node.name} className="glass-card p-4">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#816934] dark:text-[#C8B184]">
                  {node.group}
                </span>
                <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                  {node.name}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#F4F1EA]/80">
                  {node.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
