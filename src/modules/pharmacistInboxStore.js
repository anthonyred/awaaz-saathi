export const PHARMACIST_INBOX_KEY = 'awaaz-saathi.pharmacistInbox.v1';
export const PHARMACIST_INBOX_LIMIT = 100;
const CHANNEL_NAME = 'awaaz-saathi.pharmacistInbox';
const allowedCategories = new Set(['teach_back_clarification', 'sample_help']);
let generatedId = 0;

function validItem(item) {
  return Boolean(item && typeof item === 'object' && !Array.isArray(item)
    && typeof item.id === 'string' && /^local-flag-\d{10,13}-\d{1,12}$/u.test(item.id)
    && allowedCategories.has(item.category)
    && item.messagePromptId === 'inbox.flagDetails'
    && typeof item.createdAt === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(item.createdAt)
    && Number.isFinite(Date.parse(item.createdAt))
    && typeof item.acknowledged === 'boolean'
    && Object.keys(item).length === 5);
}

function safeRead(storage) {
  try {
    const value = storage.getItem(PHARMACIST_INBOX_KEY);
    if (value && value.length > 80_000) return [];
    const parsed = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? parsed.slice(-PHARMACIST_INBOX_LIMIT).filter(validItem) : [];
  } catch { return []; }
}

function notify(environment) {
  try {
    if (typeof environment.BroadcastChannel !== 'function') return;
    const channel = new environment.BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: 'inbox_updated', version: 1 });
    channel.close();
  } catch { /* The local storage event remains the fallback. */ }
}

function publish(items, environment) {
  try {
    environment.localStorage.setItem(PHARMACIST_INBOX_KEY, JSON.stringify(items));
    notify(environment);
    return true;
  } catch { return false; }
}

function createItem({ category, now = () => new Date() }) {
  generatedId += 1;
  return {
    id: `local-flag-${now().getTime()}-${generatedId}`,
    category,
    messagePromptId: 'inbox.flagDetails',
    createdAt: now().toISOString(),
    acknowledged: false,
  };
}

function appendItem({ category, environment = globalThis, now }) {
  if (!allowedCategories.has(category)) return { ok: false, reason: 'invalid_category' };
  try {
    const current = safeRead(environment.localStorage);
    if (current.length >= PHARMACIST_INBOX_LIMIT) return { ok: false, reason: 'inbox_full' };
    const item = createItem({ category, now });
    const next = [...current, item];
    if (!publish(next, environment)) return { ok: false, reason: 'storage_unavailable' };
    return { ok: true, item, items: next };
  } catch { return { ok: false, reason: 'storage_unavailable' }; }
}

export function addTeachBackFlag(environment = globalThis, options = {}) {
  return appendItem({ category: 'teach_back_clarification', environment, now: options.now });
}

export function seedSampleFlag(environment = globalThis, options = {}) {
  return appendItem({ category: 'sample_help', environment, now: options.now });
}

export function acknowledgeInboxItem(id, environment = globalThis) {
  if (typeof id !== 'string' || id.length > 64) return { ok: false, reason: 'invalid_id' };
  try {
    const items = safeRead(environment.localStorage).map((item) => item.id === id ? { ...item, acknowledged: true } : item);
    if (!publish(items, environment)) return { ok: false, reason: 'storage_unavailable' };
    return { ok: true, items };
  } catch { return { ok: false, reason: 'storage_unavailable' }; }
}

export function clearInbox(environment = globalThis) {
  if (!publish([], environment)) return { ok: false, reason: 'storage_unavailable' };
  return { ok: true, items: [] };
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
      channel.onmessage = (event) => {
        const data = event?.data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) return;
        if (Object.keys(data).length !== 2 || data.type !== 'inbox_updated' || data.version !== 1) return;
        update();
      };
    }
  } catch { channel = null; }
  update();
  return () => {
    environment.removeEventListener?.('storage', onStorage);
    channel?.close();
  };
}
