import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { disableForumPush, enableForumPush, forumPushActive, getForumPushKey, prepareForumPush, supportsForumPush } from '../../utils/forumPush';

export function ForumPushControl({ userId }: { userId: string }) {
  const [key, setKey] = useState('');
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const supported = supportsForumPush();
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const needsHomeScreen = ios && !window.matchMedia('(display-mode: standalone)').matches;

  useEffect(() => {
    let current = true;
    async function initialize() {
      try {
        const { public_key } = await getForumPushKey();
        if (!public_key || !current) return;
        setKey(public_key);
        if (!supported || needsHomeScreen) return;
        const next = await prepareForumPush();
        const enabled = await forumPushActive(next);
        if (current) { setRegistration(next); setActive(enabled); }
      } catch {
        if (current) setError('Phone notification settings could not be loaded.');
      }
    }
    void initialize();
    return () => { current = false; };
  }, [userId, supported, needsHomeScreen]);

  const toggle = async () => {
    if (!registration || busy) return;
    setBusy(true); setError('');
    try {
      if (active) await disableForumPush(registration);
      else await enableForumPush(registration, key);
      setActive(!active);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Phone notification settings could not be saved.');
    } finally { setBusy(false); }
  };

  if (!key) return null;
  if (needsHomeScreen) return <p className="talk-hint">On iPhone or iPad, add Iceberg X to your Home Screen and open it there to enable notifications.</p>;
  if (!supported) return <p className="talk-hint">Phone notifications require a supported browser and a secure connection.</p>;
  return <div className="talk-forum-push">
    <button type="button" className="talk-btn is-ghost" disabled={!registration || busy} onClick={() => void toggle()}>
      {active ? <BellOff size={16}/> : <Bell size={16}/>}
      {active ? 'Turn off notifications on this device' : 'Enable notifications on this device'}
    </button>
    {error && <p className="talk-hint" role="alert">{error}</p>}
  </div>;
}
