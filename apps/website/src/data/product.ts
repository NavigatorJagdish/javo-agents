export const productGroups = [
  { title: 'Create', intro: 'Go from a rough idea to something you can review.', features: [
    { name: 'AI workspace', status: 'Preview', text: 'Draft and revise in chat with a configured local Ollama, OpenAI or Gemini provider.', href: '/workspace' },
    { name: 'Voice Studio', status: 'Setup required', text: 'Generate speech, adjust delivery and transcribe audio with supported installed engines.', href: '/voice' },
    { name: 'Content library', status: 'Preview', text: 'Import local assets, keep captions and publishing options together, and preview the exact draft before review.', href: '/how-it-works' },
  ] },
  { title: 'Run', intro: 'Automate the repeatable work and keep the final decision.', features: [
    { name: 'Workflow builder', status: 'Preview', text: 'Build revisioned graphs with manual triggers, branches, model steps and owner approval checkpoints.', href: '/workflows' },
    { name: 'Reviewed publishing', status: 'Setup required', text: 'Connect supported accounts through official APIs. Review the exact destination and visibility, then check the receipt after a submission. Live YouTube acceptance is still pending.', href: '/integrations' },
    { name: 'Timers & external engines', status: 'Setup required', text: 'Arm supported reviewed timers and connect a separately configured n8n runner. Workflows do not automatically replay uncertain publications.', href: '/workflows' },
  ] },
  { title: 'Manage', intro: 'See what ran, where data went and who approved it.', features: [
    { name: 'Goals & team', status: 'Preview', text: 'Track goals, measurements and run history. Use supported specialists; the rest of the AI team is roadmap, not active automation.', href: '/agents' },
    { name: 'Provider & usage controls', status: 'Setup required', text: 'Choose local or configured cloud models, manage saved credentials and review usage. Cloud calls send requests to the provider you choose.', href: '/security' },
    { name: 'Backup & recovery', status: 'Preview', text: 'Export an encrypted database snapshot and restore offline to a separate profile. This does not include vault keys or original media.', href: '/security' },
    { name: 'Android & cloud', status: 'Experimental', text: 'The Android companion and cloud deployment are still being tested. The first release focus is the Windows desktop.', href: '/roadmap' },
  ] },
] as const;
