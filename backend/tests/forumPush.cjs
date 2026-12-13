module.exports = async ({ db, chat, cube, other, staff }) => {
  const assert = require('node:assert/strict');
  const { createECDH, randomBytes, randomUUID } = require('node:crypto');
  const push = require('../dist/services/forumPush.service');
  const room = await chat.createChatRoom(cube, { name: 'Push test', member_ids: [other.id] });
  if (!push.forumPushEnabled) {
    const message = await chat.sendChatMessage(cube, room.id, { body: 'Push disabled' });
    assert.equal(await db.forumChatPushJob.count({ where: { message_id: message.id } }), 0);
    return;
  }

  const device = () => {
    const key = createECDH('prime256v1');
    return {
      endpoint: 'https://fcm.googleapis.com/fcm/send/' + randomUUID(),
      keys: { p256dh: key.generateKeys().toString('base64url'), auth: randomBytes(16).toString('base64url') },
    };
  };
  const sender = device(), recipient = device(), outsider = device();
  await assert.rejects(push.savePushSubscription(other.id, { ...recipient, endpoint: 'http://127.0.0.1/' }), e => e.status === 400);
  await assert.rejects(push.savePushSubscription(other.id, { ...recipient, endpoint: 'https://fcm.googleapis.com.evil.example/fcm/send/token' }), e => e.status === 400);
  await push.savePushSubscription(cube.id, sender);
  await push.savePushSubscription(other.id, recipient);
  await push.savePushSubscription(staff.id, outsider);
  await assert.rejects(push.savePushSubscription(staff.id, { ...outsider, endpoint: recipient.endpoint }), e => e.status === 409);
  assert.equal((await push.pushSubscriptionStatus(other.id, recipient)).active, true);
  assert.equal((await push.pushSubscriptionStatus(staff.id, recipient)).active, false);
  await push.removePushSubscription(staff.id, recipient);

  const webPush = require('web-push');
  const network = webPush.sendNotification;
  const deliveries = [];
  webPush.sendNotification = async (sub, payload, options) => deliveries.push({ endpoint: sub.endpoint, payload: JSON.parse(payload), options });
  try {
    const message = await chat.sendChatMessage(cube, room.id, { body: 'Merhaba!\nYeni mesaj 👋' });
    assert.ok(await db.forumChatPushJob.findUnique({ where: { message_id: message.id } }));
    await push.deliverChatPush(message.id);
    assert.deepEqual(deliveries.map(record => record.endpoint), [recipient.endpoint]);
    assert.deepEqual(Object.keys(deliveries[0].payload).sort(), ['message', 'preview', 'room', 'sender', 'tag']);
    assert.equal(deliveries[0].payload.sender, 'Integration test');
    assert.equal(deliveries[0].payload.room, room.id);
    assert.equal(deliveries[0].payload.message, message.id);
    assert.equal(deliveries[0].payload.preview, 'Merhaba! Yeni mesaj 👋');

    await assert.rejects(chat.setChatPushMuted(staff, room.id, true), e => e.status === 404);
    await chat.setChatPushMuted(other, room.id, true);
    assert.equal((await chat.chatRoomDetails(other, room.id)).push_muted, true);
    await push.deliverChatPush(message.id);
    assert.equal(deliveries.length, 1);

    await chat.setChatPushMuted(other, room.id, false);
    await chat.chatPresence(other, room.id, { typing: false, read_message_id: message.id });
    await push.deliverChatPush(message.id);
    assert.equal(deliveries.length, 1);
    const next = await chat.sendChatMessage(cube, room.id, { body: '👋'.repeat(200) });
    await push.deliverChatPush(next.id);
    assert.equal(deliveries.length, 2);
    assert.equal(deliveries[0].options.topic, deliveries[1].options.topic);
    assert.equal(deliveries[1].payload.message, next.id);
    assert.equal(deliveries[1].payload.preview, '👋'.repeat(159) + '…');

    const { sealText } = require('../dist/services/forumChatCrypto.service');
    const file = await db.forumChatAttachment.create({ data: {
      room_id: room.id, uploader_id: cube.id, original_name: sealText(room.id, 'voice-123.m4a'),
      byte_size: 32, storage_key: randomUUID(),
    } });
    const voice = await chat.sendChatMessage(cube, room.id, { body: '', attachment_ids: [file.id] });
    await push.deliverChatPush(voice.id);
    assert.equal(deliveries[2].payload.preview, '🎙 Voice message');
    const { rooms } = await chat.listChatRooms(other, 1);
    assert.equal(rooms.find(row => row.id === room.id).last_message.body, '🎙 Voice message');
    const reply = await chat.sendChatMessage(other, room.id, { body: 'Thanks', reply_to_id: voice.id });
    const { messages } = await chat.chatMessages(cube, room.id, 1);
    assert.equal(messages.find(row => row.id === reply.id).reply_to.body, '🎙 Voice message');

    await chat.removeChatMember(cube, room.id, other.id);
    await push.deliverChatPush(next.id);
    assert.equal(deliveries.length, 3);
    await push.removePushSubscription(other.id, recipient);
    assert.equal((await push.pushSubscriptionStatus(other.id, recipient)).active, false);
  } finally {
    webPush.sendNotification = network;
    for (const { endpoint } of [sender, recipient, outsider]) {
      await db.forumPushSubscription.deleteMany({ where: { endpoint } });
    }
  }
  console.log('PASS: push queue, member-only delivery, mute, read cursor, account/device ownership and message previews.');
};
