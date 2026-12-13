import { createECDH, createHash, ECDH } from 'node:crypto';
import { Prisma } from '@prisma/client';
import webPush from 'web-push';
import { FORUM_ENABLED } from '../config/env';
import { badRequest, conflict, notFound } from '../utils/http';
import prisma from './prisma';
import { openText } from './forumChatCrypto.service';
import { syncMissionRoom } from './forumMissionRoom.service';

function readPushConfig() {
  if (!FORUM_ENABLED || process.env.FORUM_WEB_PUSH_ENABLED !== 'true') return null;
  const publicKey = process.env.WEB_PUSH_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  try {
    webPush.setVapidDetails(subject, publicKey, privateKey);
    const key = createECDH('prime256v1');
    key.setPrivateKey(Buffer.from(privateKey, 'base64url'));
    if (key.getPublicKey().toString('base64url') !== publicKey) return null;
    return { publicKey, privateKey, subject };
  } catch {
    return null;
  }
}
const config = readPushConfig();
export const forumPushEnabled = !!config;
const LIFETIME_MS = 10 * 60_000;
const FIRST_DELIVERY_DELAY_MS = 4000;
const LEASE_MS = 120_000;
const MAX_PREVIEW_LENGTH = 160;

// Browser-supplied subscription URLs become outbound requests. Accept only supported
// push services, and validate again before delivery. web-push does not follow redirects.
function pushEndpoint(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) throw badRequest('Invalid push subscription.');
  let url: URL;
  try { url = new URL(value); } catch { throw badRequest('Invalid push subscription.'); }
  const allowed = (url.hostname === 'fcm.googleapis.com' && url.pathname.startsWith('/fcm/send/'))
    || (url.hostname === 'updates.push.services.mozilla.com' && url.pathname.startsWith('/wpush/'))
    || (url.hostname === 'web.push.apple.com' && url.pathname.length > 1)
    || (/^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname) && url.pathname.startsWith('/'));
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || !allowed)
    throw badRequest('This push provider is not supported.');
  return url.href;
}

function checkedKey(value: unknown, bytes: number) {
  if (typeof value !== 'string' || value.length > 90 || !/^[A-Za-z0-9_-]+$/.test(value))
    throw badRequest('Invalid push subscription keys.');
  const decoded = Buffer.from(value, 'base64url');
  if (decoded.length !== bytes || decoded.toString('base64url') !== value) throw badRequest('Invalid push subscription keys.');
  return decoded;
}

export function pushConfig() { return { public_key: config?.publicKey ?? null }; }

export async function savePushSubscription(userId: string, data: Record<string, unknown>) {
  if (!config) throw notFound('Phone notifications are unavailable.');
  const endpoint = pushEndpoint(data.endpoint);
  const keys = data.keys as { p256dh?: unknown; auth?: unknown } | undefined;
  const p256dh = checkedKey(keys?.p256dh, 65);
  const auth = checkedKey(keys?.auth, 16);
  if (p256dh[0] !== 4) throw badRequest('Invalid push subscription keys.');
  try { ECDH.convertKey(p256dh, 'prime256v1'); } catch { throw badRequest('Invalid push subscription keys.'); }
  const values = { endpoint, user_id: userId, p256dh: p256dh.toString('base64url'), auth: auth.toString('base64url') };
  // Registering the same browser under another account requires both subscription keys.
  const created = await prisma.forumPushSubscription.createMany({ data: [values], skipDuplicates: true });
  if (!created.count) {
    const matched = await prisma.forumPushSubscription.updateMany({
      where: { endpoint, p256dh: values.p256dh, auth: values.auth },
      data: { user_id: userId, created_at: new Date() },
    });
    if (!matched.count) throw conflict('Reset this browser’s notification subscription and enable it again.');
  }
  return { active: true };
}

export async function pushSubscriptionStatus(userId: string, data: Record<string, unknown>) {
  if (!config) return { active: false };
  const endpoint = pushEndpoint(data.endpoint);
  return { active: !!await prisma.forumPushSubscription.count({ where: { endpoint, user_id: userId } }) };
}

export async function removePushSubscription(userId: string, data: Record<string, unknown>) {
  const endpoint = pushEndpoint(data.endpoint);
  await prisma.forumPushSubscription.deleteMany({ where: { endpoint, user_id: userId } });
  return { active: false };
}

export async function enqueueChatPush(tx: Prisma.TransactionClient, messageId: string) {
  if (!config) return;
  await tx.forumChatPushJob.create({
    data: { message_id: messageId, available_at: new Date(Date.now() + FIRST_DELIVERY_DELAY_MS) },
  });
}

export async function chatPushRecipients(messageId: string) {
  return prisma.$transaction(async tx => {
    const message = await tx.forumChatMessage.findUnique({
      where: { id: messageId },
      select: { id: true, room_id: true, author_id: true, created_at: true, deleted_at: true },
    });
    if (!message || message.deleted_at || !message.author_id) return null;
    const rooms = await tx.$queryRaw<{ mission_id: string | null }[]>`SELECT mission_id FROM "ForumChatRoom" WHERE id = ${message.room_id} FOR UPDATE`;
    if (!rooms.length) return null;
    if (rooms[0].mission_id) await syncMissionRoom(tx, message.room_id);
    const content = await tx.forumChatMessage.findUnique({
      where: { id: message.id, deleted_at: null },
      select: { body: true, poll: { select: { question: true } }, _count: { select: { attachments: true } } },
    });
    if (!content) return null;
    const devices = await tx.forumPushSubscription.findMany({
      where: {
        user_id: { not: message.author_id },
        created_at: { lte: message.created_at },
        user: { forum_chat_memberships: { some: {
          room_id: message.room_id, push_muted: false, joined_at: { lte: message.created_at },
          OR: [{ read_at: null }, { read_at: { lt: message.created_at } },
            { read_at: message.created_at, read_message_id: { lt: message.id } }],
        } } },
      },
    });
    return { roomId: message.room_id, devices, content };
  });
}

export async function deliverChatPush(messageId: string) {
  if (!config) return;
  const delivery = await chatPushRecipients(messageId);
  if (!delivery?.devices.length) return;
  const tag = createHash('sha256').update(delivery.roomId).digest('base64url').slice(0, 32);
  const { body, poll, _count } = delivery.content;
  const text = openText(delivery.roomId, body)
    || (poll ? `📊 ${openText(delivery.roomId, poll.question)}` : '')
    || (_count.attachments ? 'Attachment' : '');
  const characters = Array.from(text.replace(/\s+/g, ' ').trim());
  const preview = characters.length > MAX_PREVIEW_LENGTH
    ? characters.slice(0, MAX_PREVIEW_LENGTH - 1).join('') + '…'
    : characters.join('');
  const payload = JSON.stringify({ room: delivery.roomId, message: messageId, tag, preview });
  let retry = false;
  const send = async (device: typeof delivery.devices[number]) => {
    try { pushEndpoint(device.endpoint); } catch { return; }
    try {
      await webPush.sendNotification({ endpoint: device.endpoint, keys: { auth: device.auth, p256dh: device.p256dh } }, payload, {
        TTL: 120, topic: tag, timeout: 4500, vapidDetails: config,
      });
    } catch (error) {
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await prisma.forumPushSubscription.deleteMany({
          where: { endpoint: device.endpoint, user_id: device.user_id, created_at: device.created_at },
        });
      } else if (!status || status === 429 || status >= 500) {
        retry = true;
      }
    }
  };
  for (let index = 0; index < delivery.devices.length; index += 8) {
    await Promise.all(delivery.devices.slice(index, index + 8).map(send));
  }
  if (retry) throw new Error('Temporary push delivery failure.');
}

export function startForumPushWorker() {
  if (!config) return;
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      await prisma.forumChatPushJob.deleteMany({ where: { created_at: { lt: new Date(+now - LIFETIME_MS) } } });
      const jobs = await prisma.forumChatPushJob.findMany({ where: { available_at: { lte: now } }, orderBy: { available_at: 'asc' }, take: 10 });
      await Promise.all(jobs.map(async job => {
        const lease = new Date(Date.now() + LEASE_MS);
        const claimed = await prisma.forumChatPushJob.updateMany({
          where: { message_id: job.message_id, available_at: job.available_at },
          data: { available_at: lease, attempts: { increment: 1 } },
        });
        if (!claimed.count) return;
        const owned = { message_id: job.message_id, available_at: lease };
        try { if (job.attempts < 3) await deliverChatPush(job.message_id); }
        catch {
          if (job.attempts < 2) {
            await prisma.forumChatPushJob.updateMany({ where: owned, data: { available_at: new Date(Date.now() + 15_000 * (job.attempts + 1)) } });
            return;
          }
          console.warn('Forum push delivery failed after retries.');
        }
        await prisma.forumChatPushJob.deleteMany({ where: owned });
      }));
    } catch {
      console.warn('Forum push queue is unavailable.');
    } finally {
      running = false;
    }
  };
  setInterval(() => void run(), 2000).unref();
}
