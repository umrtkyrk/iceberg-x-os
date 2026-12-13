// Runs only in the disposable schema created by forum.database.cjs.
module.exports = async db => {
  const assert = require('node:assert/strict');
  const { resolveForumPushIdentity } = require('../dist/services/forumPushIdentity.service');
  const webPush = require('web-push');
  const origin = 'https://forum.example.test';
  const env = { NODE_ENV: 'production', FORUM_ENABLED: 'true' };
  const resolve = (extra = {}, url = origin) => resolveForumPushIdentity(db, { ...env, ...extra }, url);

  assert.equal(await resolve({ FORUM_ENABLED: 'false' }), null);
  assert.equal(await resolve({ FORUM_WEB_PUSH_ENABLED: 'false' }), null);
  assert.equal(await resolve({ NODE_ENV: 'test' }), null);
  await assert.rejects(resolve({}, 'http://forum.example.test'), /requires HTTPS/);
  const manual = webPush.generateVAPIDKeys();
  await assert.rejects(resolve({ WEB_PUSH_PUBLIC_KEY: manual.publicKey }), /Incomplete/);
  await assert.rejects(resolve({ WEB_PUSH_PUBLIC_KEY: manual.publicKey, WEB_PUSH_PRIVATE_KEY: webPush.generateVAPIDKeys().privateKey }), /Mismatched/);
  const explicit = await resolve({ WEB_PUSH_PUBLIC_KEY: manual.publicKey, WEB_PUSH_PRIVATE_KEY: manual.privateKey });
  assert.equal(explicit.publicKey, manual.publicKey);
  assert.equal(await db.forumPushIdentity.count(), 0);

  const user = await db.user.create({ data: { name: 'Push test', email: 'push-identity@example.invalid', role: 'CUBE', password_hash: 'unusable-test-only' } });
  await db.forumPushSubscription.create({ data: { endpoint: 'test-restore', user_id: user.id, p256dh: 'test', auth: 'test' } });
  await assert.rejects(resolve(), /Restore the original/);
  assert.equal(await db.forumPushIdentity.count(), 0);
  await db.forumPushSubscription.delete({ where: { endpoint: 'test-restore' } });
  await db.user.delete({ where: { id: user.id } });

  const identities = await Promise.all(Array.from({ length: 6 }, () => resolve()));
  assert.equal(new Set(identities.map(x => x.publicKey)).size, 1);
  const initial = identities[0];
  assert.equal(initial.subject, origin);
  const restarted = await resolve({ FORUM_WEB_PUSH_ENABLED: 'auto' });
  assert.equal(restarted.publicKey, initial.publicKey);
  assert.ok(restarted.privateKey === initial.privateKey);
  const record = await db.forumPushIdentity.findFirstOrThrow();
  assert.ok(record.encrypted_private_key.startsWith('enc:v1:'));
  assert.ok(!record.encrypted_private_key.includes(initial.privateKey));
  assert.equal(await db.forumPushIdentity.count(), 1);
  await db.forumPushIdentity.update({ where: { id: record.id }, data: { encrypted_private_key: 'enc:v1:corrupt' } });
  await assert.rejects(resolve());
  assert.equal((await db.forumPushIdentity.findFirstOrThrow()).public_key, record.public_key);
  await db.forumPushIdentity.update({ where: { id: record.id }, data: { encrypted_private_key: record.encrypted_private_key } });
  console.log('PASS: auto setup, HTTPS, flags, explicit VAPID pair, concurrent startup, restart and encrypted identity recovery safeguards.');
};
