import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

const workerSource = readFileSync(new URL('../public/forum-push-sw.js', import.meta.url), 'utf8');
const origin = 'https://forum.example.test';
const room = 'b3802ed4-f3be-4ad3-8fec-8212a30d2321';
const message = '643cc132-bf3e-4dce-a6f6-96df3d886803';
const target = '/forum?view=rooms&room=' + room + '&message=' + message;

function clickHandler(clients, caches) {
  let click;
  vm.runInNewContext(workerSource, {
    URL, URLSearchParams, Response, caches,
    self: { location: { origin }, clients, addEventListener(type, handler) { if (type === 'notificationclick') click = handler; } },
  });
  return () => new Promise((resolve, reject) => click({
    notification: { data: { room, message }, close() {} },
    waitUntil: promise => promise.then(resolve, reject),
  }));
}

test('group push previews and opens the exact local message and supports older room-only notifications', async () => {
  const handlers = new Map(), opened = [], notices = [];
  const tag = 'd'.repeat(32);
  vm.runInNewContext(workerSource, {
    URL, URLSearchParams,
    self: {
      location: { origin },
      addEventListener: (type, handler) => handlers.set(type, handler),
      registration: { showNotification: async (title, details) => notices.push({ title, ...details }) },
      clients: { matchAll: async () => [], openWindow: async url => { opened.push(url); return { url }; } },
    },
  });
  await new Promise(resolve => handlers.get('push')({
    data: { json: () => ({ room, message, tag, sender: 'Ece Demo', preview: 'Merhaba 👋', url: 'https://example.invalid' }) },
    waitUntil: promise => resolve(promise),
  }));
  assert.equal(notices[0].title, 'Ece Demo');
  assert.equal(notices[0].body, 'Merhaba 👋');
  assert.equal(notices[0].tag, 'forum-room-' + tag);
  assert.equal(notices[0].renotify, true);
  assert.deepEqual(Object.keys(notices[0].data), ['room', 'message']);
  assert.equal(notices[0].data.message, message);
  await new Promise(resolve => handlers.get('push')({
    data: { json: () => ({ room, tag }) },
    waitUntil: promise => resolve(promise),
  }));
  assert.equal(notices[1].title, 'Iceberg X');
  assert.equal(notices[1].body, 'You have a new group message.');
  let closed = false;
  await new Promise(resolve => handlers.get('notificationclick')({
    notification: { ...notices[0], close: () => { closed = true; } },
    waitUntil: promise => resolve(promise),
  }));
  assert.equal(closed, true);
  await new Promise(resolve => handlers.get('notificationclick')({
    notification: { ...notices[1], close() {} },
    waitUntil: promise => resolve(promise),
  }));
  await new Promise(resolve => handlers.get('notificationclick')({
    notification: { data: { room, message: 'https://example.invalid' }, close() {} },
    waitUntil: promise => resolve(promise),
  }));
  const roomUrl = origin + '/forum?view=rooms&room=' + room;
  assert.deepEqual(opened, [roomUrl + '&message=' + message, roomUrl, roomUrl]);
  handlers.get('notificationclick')({
    notification: { data: { room: 'https://example.invalid' }, close() {} },
    waitUntil() { assert.fail('Invalid link should not be opened'); },
  });
});

test('notification tap navigates an already open Home Screen app to the message', async () => {
  const calls = [];
  const client = {
    url: origin + '/dashboard',
    navigate: async url => { calls.push(url); return client; },
    focus: async () => { calls.push('focused'); return client; },
  };
  await clickHandler({
    matchAll: async () => [client],
    openWindow: async () => assert.fail('The running app should be reused'),
  })();
  assert.deepEqual(calls, [origin + target, 'focused']);
});

test('a cold launch that opens the start page recovers the tapped message once', async () => {
  const entries = new Map(), redirects = [], messages = [], navigationAttempts = [];
  const cache = {
    put: async (key, response) => entries.set(key, response),
    delete: async key => entries.delete(key),
  };
  const caches = { open: async () => cache, match: async key => entries.get(key)?.clone() };
  const client = {
    url: origin + '/',
    navigate: async url => { navigationAttempts.push(url); return null; },
    postMessage: event => messages.push(event.type),
    focus: async () => client,
  };
  await clickHandler({
    matchAll: async () => [],
    openWindow: async url => {
      assert.equal(url, origin + target);
      assert.equal(entries.size, 1, 'The click must be saved before the browser opens');
      return client;
    },
  }, caches)();
  assert.deepEqual(navigationAttempts, [origin + target]);
  assert.deepEqual(messages, ['forum-push-click']);

  const pageSource = readFileSync(new URL('../src/utils/forumPushNavigation.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(pageSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {}, events = new Map();
  vm.runInNewContext(outputText, {
    exports, caches, URLSearchParams,
    window: {
      isSecureContext: true, caches,
      addEventListener: (type, handler) => events.set(type, handler),
      location: { pathname: '/', search: '', replace: url => redirects.push(url) },
    },
    document: { visibilityState: 'visible', addEventListener() {} },
    navigator: { serviceWorker: { addEventListener() {} } },
  });
  exports.startForumPushNavigation();
  await events.get('pageshow')();
  await events.get('focus')();
  assert.deepEqual(redirects, [target]);
  assert.equal(entries.size, 0);
});
