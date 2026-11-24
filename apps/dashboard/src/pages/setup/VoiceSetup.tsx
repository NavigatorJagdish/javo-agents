import React from 'react';
import {Link} from 'react-router-dom';
import {Mic} from 'lucide-react';
import {SetupStepCard} from './SetupStepCard';
export const VoiceSetup:React.FC=()=> <SetupStepCard title="Dashboard chat and audio tools" subtitle="Choose conversation or audio creation." icon={<Mic className="h-6 w-6"/>} prevPath="/setup/telegram" nextPath="/setup/privacy">
<p>Dashboard sends text through your selected API. Turn on Voice in its composer to use microphone input, spoken replies and runtime controls. Automation can stay paused for conversation.</p>
<p>Voice Studio creates editable audio with independent Kokoro/Whisper models. Ollama is not required. Wake word and custom voice training remain pending; this guide does not certify microphone or voice quality.</p>
<div className="flex flex-wrap gap-4"><Link className="underline" to="/">Open Dashboard chat</Link><Link className="underline" to="/voice-studio">Open Voice Studio</Link></div>
</SetupStepCard>;
