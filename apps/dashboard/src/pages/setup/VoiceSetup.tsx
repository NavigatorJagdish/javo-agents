import React from 'react';
import {Link} from 'react-router-dom';
import {Mic} from 'lucide-react';
import {SetupStepCard} from './SetupStepCard';
export const VoiceSetup:React.FC=()=> <SetupStepCard title="Chat, Voice Chat and Voice Studio" subtitle="Choose conversation or audio creation." icon={<Mic className="h-6 w-6"/>} prevPath="/setup/telegram" nextPath="/setup/privacy">
<p>Chat replies as text through your saved OpenAI or Gemini API. Voice Chat adds microphone input, device speech playback and supported runtime controls. Automation can stay paused for conversation.</p>
<p>Voice Studio creates editable audio with independent Kokoro/Whisper models. Ollama is not required. Wake word and custom voice training remain pending; this guide does not certify microphone or voice quality.</p>
<div className="flex flex-wrap gap-4"><Link className="underline" to="/chat">Open Chat</Link><Link className="underline" to="/voice-chat">Open Voice Chat</Link><Link className="underline" to="/voice-studio">Open Voice Studio</Link></div>
</SetupStepCard>;
