import { Button } from '@javo/design-system';
import { useNavigate } from 'react-router-dom';
import { putWorkspaceDraft } from './workspaceDraft';

export function StudioDraftActions({ text }: { text: string }) {
  const navigate = useNavigate();
  const brief = text.trim();

  if (!brief || brief.length > 2000) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" onClick={() => {
        putWorkspaceDraft('image', brief);
        navigate('/studio');
      }}>
        Use as image brief
      </Button>
      <Button size="sm" variant="secondary" onClick={() => {
        putWorkspaceDraft('video', brief);
        navigate('/studio');
      }}>
        Use as video brief
      </Button>
    </div>
  );
}
