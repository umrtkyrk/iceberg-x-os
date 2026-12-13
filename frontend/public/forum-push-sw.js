const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const clickCache = 'forum-push-click-v1';
const clickKey = '/__forum-push-click';

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));

self.addEventListener('push', event => {
  let payload;
  try { payload = event.data?.json(); } catch { return; }
  if (!idPattern.test(payload?.room) || !/^[\w-]{32}$/.test(payload?.tag)) return;
  const sender = (typeof payload.sender === 'string' && payload.sender.trim()) || 'Iceberg X';
  event.waitUntil(self.registration.showNotification(sender, {
    body: (typeof payload.preview === 'string' && payload.preview.trim()) || 'You have a new group message.',
    icon: '/images/brand/iceberg-x-icon-192.png',
    tag: 'forum-room-' + payload.tag,
    renotify: true,
    data: {
      room: payload.room,
      ...(idPattern.test(payload.message) ? { message: payload.message } : {}),
    },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const { room, message } = event.notification.data || {};
  if (!idPattern.test(room)) return;
  const destination = new URL('/forum', self.location.origin);
  destination.search = new URLSearchParams({
    view: 'rooms', room, ...(idPattern.test(message) ? { message } : {}),
  }).toString();
  event.waitUntil((async () => {
    // A Home Screen launch can open the manifest's start URL instead of this URL.
    // Keep the tapped destination available until the app starts or resumes.
    try {
      const cache = await caches.open(clickCache);
      await cache.put(clickKey, new Response(JSON.stringify({
        room, message, expiresAt: Date.now() + 120_000,
      })));
    } catch { /* Navigation still works without browser storage. */ }

    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(window => window.url === destination.href)
      || windows.find(window => new URL(window.url).origin === destination.origin);
    const navigateAndFocus = async client => {
      const navigated = client.url === destination.href
        ? client : await client.navigate(destination.href).catch(() => null);
      return navigated && await navigated.focus().catch(() => null);
    };
    if (existing && await navigateAndFocus(existing)) return;

    const opened = await self.clients.openWindow(destination.href).catch(() => null);
    if (opened && (opened.url === destination.href || await navigateAndFocus(opened))) return;
    const fallback = opened || existing;
    if (fallback) {
      fallback.postMessage({ type: 'forum-push-click' });
      await fallback.focus().catch(() => {});
    }
  })());
});
