const clickCache = 'forum-push-click-v1';
const clickKey = '/__forum-push-click';
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function startForumPushNavigation() {
  if (!window.isSecureContext || !('caches' in window) || !('serviceWorker' in navigator)) return;

  const followClick = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const response = await caches.match(clickKey, { cacheName: clickCache });
      if (!response || document.visibilityState !== 'visible') return;
      const cache = await caches.open(clickCache);
      // Consume the click once, even when the page receives both focus and a worker message.
      if (!await cache.delete(clickKey)) return;
      const { room, message, expiresAt } = await response.json();
      if (!idPattern.test(room) || typeof expiresAt !== 'number' || expiresAt <= Date.now()) return;
      const query = new URLSearchParams({
        view: 'rooms', room, ...(idPattern.test(message) ? { message } : {}),
      });
      const destination = `/forum?${query}`;
      if (destination !== window.location.pathname + window.location.search) window.location.replace(destination);
    } catch { /* The worker can still navigate directly. */ }
  };

  navigator.serviceWorker.addEventListener('message', event => {
    if (event.data?.type === 'forum-push-click') void followClick();
  });
  window.addEventListener('pageshow', followClick);
  window.addEventListener('focus', followClick);
  document.addEventListener('visibilitychange', followClick);
  void followClick();
}
