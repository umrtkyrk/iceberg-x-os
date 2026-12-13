import { createECDH } from 'node:crypto';
import type { PrismaClient } from '@prisma/client';
import webPush from 'web-push';
import { isSealedText, openText, sealText } from './forumChatCrypto.service';

// Room IDs are UUIDs. Reserve a separate authenticated encryption context for this key.
const identityId = 'system:forum-vapid:v1';

function verifyPair(subject: string, publicKey: string, privateKey: string) {
  const key = createECDH('prime256v1');
  key.setPrivateKey(Buffer.from(privateKey, 'base64url'));
  if (key.getPublicKey().toString('base64url') !== publicKey) throw new Error('Mismatched VAPID pair');
  webPush.setVapidDetails(subject, publicKey, privateKey);
  return { subject, publicKey, privateKey };
}

async function storedIdentity(db: PrismaClient) {
  const where = { id: identityId };
  const saved = await db.forumPushIdentity.findUnique({ where });
  if (saved) return saved;

  // A missing environment pair or incomplete restore must never orphan existing devices.
  if (await db.forumPushSubscription.findFirst({ select: { created_at: true } })) {
    throw new Error('Restore the original VAPID identity before enabling push');
  }
  const keys = webPush.generateVAPIDKeys();
  // A concurrent first boot may win the insert. All instances read the winner.
  await db.forumPushIdentity.createMany({
    data: [{ ...where, public_key: keys.publicKey, encrypted_private_key: sealText(identityId, keys.privateKey) }],
    skipDuplicates: true,
  });
  return db.forumPushIdentity.findUniqueOrThrow({ where });
}

export async function resolveForumPushIdentity(db: PrismaClient, env: NodeJS.ProcessEnv, appUrl: string) {
  const flag = env.FORUM_WEB_PUSH_ENABLED?.trim() || 'auto';
  const production = env.NODE_ENV === 'production';
  if (env.FORUM_ENABLED !== 'true' || (flag !== 'true' && !(flag === 'auto' && production))) return null;

  const origin = new URL(appUrl);
  const https = origin.protocol === 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (production && !https) throw new Error('Production push requires HTTPS');
  const subject = env.WEB_PUSH_SUBJECT?.trim() || (https ? origin.origin : '');
  if (!subject || !/^(https:\/\/|mailto:)/i.test(subject)) throw new Error('Missing VAPID contact');

  const publicKey = env.WEB_PUSH_PUBLIC_KEY?.trim();
  const privateKey = env.WEB_PUSH_PRIVATE_KEY?.trim();
  if (publicKey || privateKey) {
    if (!publicKey || !privateKey) throw new Error('Incomplete VAPID pair');
    return verifyPair(subject, publicKey, privateKey);
  }

  const saved = await storedIdentity(db);
  if (!isSealedText(saved.encrypted_private_key)) throw new Error('Invalid stored VAPID key');
  return verifyPair(subject, saved.public_key, openText(identityId, saved.encrypted_private_key));
}
