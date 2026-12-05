import React from 'react';
import {Link} from 'react-router-dom';
import {MessageCircle} from 'lucide-react';
import {SetupStepCard} from './SetupStepCard';
export const TelegramSetup:React.FC=()=> <SetupStepCard title="Telegram connection" subtitle="Connect your own bot and pair a private chat." icon={<MessageCircle className="h-6 w-6"/>} prevPath="/setup/autopilot" nextPath="/setup/voice"><p>Save your bot token in the encrypted connection screen, enable outbound polling and send its one-time pairing command privately. No public desktop endpoint is needed.</p><Link className="underline" to="/telegram">Open Telegram setup</Link></SetupStepCard>;
