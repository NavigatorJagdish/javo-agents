import {SpeechStudio} from '../components/SpeechStudio';
import {useWorkspaceDraft} from '../components/workspaceDraft';
import {Link} from 'react-router-dom';
export function Voice(){
 const draft=useWorkspaceDraft(['voice']);
 return <div className="space-y-6"><h1 className="text-2xl font-semibold">Voice Studio</h1><p>Prepare, customize and export speech. Chat and voice conversations have their own screens. Ollama is not needed for audio.</p><div className="flex gap-4"><Link className="underline" to="/chat">Javo Chat</Link><Link className="underline" to="/voice-chat">Voice Chat</Link></div><SpeechStudio initialText={draft?.text}/></div>;
}
