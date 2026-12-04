import {useState} from 'react';
import {Button, Card} from '@javo/design-system';
import {API_BASE_URL, apiRequest, IS_ANDROID_WORKSPACE} from '../api/client';

export function AndroidAccess() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  if (IS_ANDROID_WORKSPACE) return null;

  async function changeAccess(revoke: boolean) {
    setBusy(true);
    setCode('');
    setNotice('');
    try {
      if (revoke) {
        await apiRequest('/api/mobile-access', {method:'DELETE'});
        setNotice('Android access revoked.');
      } else {
        const result = await apiRequest<{code:string}>('/api/mobile-access/code', {method:'POST'});
        setCode(result.code);
      }
    } catch {
      setNotice('Android access could not be changed. Check that the Windows runtime is connected.');
    } finally {
      setBusy(false);
    }
  }

  return <Card className="space-y-3">
    <h2 className="font-semibold">Android test access</h2>
    <p className="text-sm">Connect your Android phone to this PC by USB. Your Javo runtime port is <strong>{new URL(API_BASE_URL).port}</strong>. Enter the one-time code on the phone within five minutes.</p>
    <div className="flex flex-wrap gap-2">
      <Button disabled={busy} onClick={() => void changeAccess(false)}>Generate Android code</Button>
      <Button disabled={busy} variant="secondary" onClick={() => void changeAccess(true)}>Revoke Android access</Button>
    </div>
    {code && <p role="status" className="select-all break-all font-mono text-lg" aria-label="Android pairing code">{code}</p>}
    {notice && <p role="status" className="text-sm">{notice}</p>}
  </Card>;
}
