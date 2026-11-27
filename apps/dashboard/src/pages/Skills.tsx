import { Card } from '@javo/design-system';

type SkillManifest = {
  id: string;
  name: string;
  version: string;
  description: string;
  license: string;
  permissions: string[];
};

const manifests = Object.values(import.meta.glob<SkillManifest>(
  '../../../../skills/core/*/manifest.json',
  { eager: true, import: 'default' },
));

export function Skills() {
  return <section className="space-y-5">
    <h1 className="text-3xl font-bold">Core skills</h1>
    <p className="text-sm">Inspect the skill manifests included with this source build. The sandbox runner and tests are available in the project checkout.</p>
    <div className="grid gap-4 md:grid-cols-2">
      {manifests.map(skill => <Card key={skill.id} className="space-y-2">
        <h2 className="text-xl font-semibold">{skill.name}</h2>
        <p className="text-sm">{skill.description}</p>
        <p className="text-sm">Version {skill.version} · {skill.license}</p>
        <p className="text-sm break-words">Declared permissions · {skill.permissions.join(', ')}</p>
      </Card>)}
    </div>
  </section>;
}
