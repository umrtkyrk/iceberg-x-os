import { API_BASE, api } from './api';

const path = '/forum/chat/push';
const worker = '/forum-push-sw.js';

export function supportsForumPush() {
  return window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export const getForumPushKey = () => api.get<{ public_key: string | null }>(path);

export async function registeredForumPush() {
  if (!supportsForumPush()) return undefined;
  const registration = await navigator.serviceWorker.getRegistration('/');
  const registeredWorker = registration?.active || registration?.waiting || registration?.installing;
  return registeredWorker && new URL(registeredWorker.scriptURL).pathname === worker ? registration : undefined;
}

export async function prepareForumPush() {
  await navigator.serviceWorker.register(worker);
  const registration = await navigator.serviceWorker.ready;
  if (new URL(registration.active!.scriptURL).pathname !== worker) throw new Error('Phone notifications are unavailable in this browser.');
  return registration;
}

export async function enableForumPush(registration: ServiceWorkerRegistration, publicKey: string) {
  // Called directly from the button handler so permission keeps the user gesture.
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Allow notifications in your browser or phone settings.');
  const key = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
  let subscription = await registration.pushManager.getSubscription();
  const previousKey = subscription?.options.applicationServerKey;
  if (subscription && previousKey && (previousKey.byteLength !== key.length || new Uint8Array(previousKey).some((byte, i) => byte !== key[i]))) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api.put(path + '/subscription', subscription.toJSON());
}

export async function forumPushActive(registration: ServiceWorkerRegistration) {
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription || Notification.permission !== 'granted') return false;
  const status = await api.post<{ active: boolean }>(path + '/status', { endpoint: subscription.endpoint });
  return status.active;
}

export async function disableForumPush(registration: ServiceWorkerRegistration, token?: string) {
  const subscription = await registration.pushManager.getSubscription();
  if (subscription) {
    // Logout captures the token before local auth state is cleared.
    const server = token
      ? fetch(API_BASE + path + '/unsubscribe', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ endpoint: subscription.endpoint }),
      }).then(response => { if (!response.ok) throw new Error('Server subscription could not be removed.'); })
      : api.post(path + '/unsubscribe', { endpoint: subscription.endpoint });
    const outcomes = await Promise.allSettled([server, subscription.unsubscribe().then(removed => {
      if (!removed) throw new Error('Browser subscription could not be removed.');
    })]);
    if (outcomes.every(outcome => outcome.status === 'rejected')) throw new Error('Could not disable phone notifications. Try again.');
  }
  const notifications = await registration.getNotifications();
  notifications.filter(notification => notification.tag.startsWith('forum-room-')).forEach(notification => notification.close());
}

export async function detachForumPush(token: string) {
  const registration = await registeredForumPush();
  if (registration) await disableForumPush(registration, token);
}
