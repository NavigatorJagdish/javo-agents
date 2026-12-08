import type {Metadata} from 'next';
import {WorkspacePreview} from '@/components/WorkspacePreview';

export const metadata:Metadata={title:'Workspace preview',description:'Explore the Javo workspace interface. A browser-only draft preview; no AI generation is sent from this page.'};
export default function WorkspacePage(){return <div className="mx-auto max-w-6xl px-5 py-6"><WorkspacePreview/></div>;}
