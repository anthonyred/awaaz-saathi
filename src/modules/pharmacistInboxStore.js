export const PHARMACIST_INBOX_KEY = 'awaaz-saathi.pharmacistInbox.v1';
const CHANNEL_NAME = 'awaaz-saathi.pharmacistInbox';
let generatedId = 0;

function safeRead(storage) {
  try {
    const value = storage.getItem(PHARMACIST_INBOX_KEY);
    const parsed = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function publish(items, environment) {
  try {
    environment.localStorage.setItem(PHARMACIST_INBOX_KEY, JSON.stringify(items));
    const channel = new environment.BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: 'inbox_updated' });
    channel.close();
    return true;
  } catch {
    try {
      environment.localStorage.setItem(PHARMACIST_INBOX_KEY, JSON.stringify(items));
      return true;
    } catch {
      return false;
    }
  }
}

function createItem({ category, messagePromptId, now = () => new Date() }) {
  generatedId += 1;
  return {
    id: `local-flag-${now().getTime()}-${generatedId}`,
    category,
    messagePromptId,
    createdAt: now().toISOString(),
    acknowledged: false,
  };
}

function appendItem({ category, messagePromptId, environment = globalThis, now }) {
  try {
    const current = safeRead(environment.localStorage);
    const item = createItem({ category, messagePromptId, now });
    const next = [...current, item];
    if (!publish(next, environment)) return { ok: false, reason: 'storage_unavailable' };
    return { ok: true, item, items: next };
  } catch {
    return { ok: false, reason: 'storage_unavailable' };
  }
}

export function addTeachBackFlag(environment = globalThis, options = {}) {
  return appendItem({
    category: 'teach_back_clarification',
    messagePromptId: 'inbox.flagDetails',
    environment,
    now: options.now,
  });
}

export function seedSampleFlag(environment = globalThis, options = {}) {
  return appendItem({
    category: 'sample_help',
    messagePromptId: 'inbox.flagDetails',
    environment,
    now: options.now,
  });
}

export function acknowledgeInboxItem(id, environment = globalThis) {
  try {
    const items = safeRead(environment.localStorage).map((item) => item.id === id ? { ...item, acknowledged: true } : item);
    if (!publish(items, environment)) return { ok: false, reason: 'storage_unavailable' };
    return { ok: true, items };
  } catch {
    return { ok: false, reason: 'storage_unavailable' };
  }
}

export function readInbox(environment = globalThis) {
  try { return safeRead(environment.localStorage); } catch { return []; }
}

export function subscribeInbox(onChange, environment = globalThis) {
  let channel = null;
  const update = () => onChange(readInbox(environment));
  const onStorage = (event) => {
    if (!event.key || event.key === PHARMACIST_INBOX_KEY) update();
  };
  environment.addEventListener?.('storage', onStorage);
  try {
    if (typeof environment.BroadcastChannel === 'function') {
      channel = new environment.BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = update;
    }
  } catch { channel = null; }
  update();
  return () => {
    environment.removeEventListener?.('storage', onStorage);
    channel?.close();
  };
}
