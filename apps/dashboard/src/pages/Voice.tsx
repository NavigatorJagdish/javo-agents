import {SpeechStudio} from '../components/SpeechStudio';
import {useWorkspaceDraft} from '../components/workspaceDraft';
import {Link} from 'react-router-dom';
export function Voice(){
 const draft=useWorkspaceDraft(['voice']);
 return <div className="space-y-6"><h1 className="text-2xl font-semibold">Voice Studio</h1><p>Prepare, customize and export speech. Open the Dashboard for text and voice conversation.</p><div className="flex gap-4"><Link className="underline" to="/">Back to Dashboard</Link></div><SpeechStudio initialText={draft?.text}/></div>;
}
