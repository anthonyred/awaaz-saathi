import { DOCTOR_NOTE_FIELDS } from '../data/doctorNoteSchema.js';

export const DOCTOR_NOTES_KEY = 'awaaz-saathi.doctorNotes.v1';
const CHANNEL_NAME = 'awaaz-saathi.doctorNotes';

function readAll(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(DOCTOR_NOTES_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}

export function readDoctorNote(token, environment = globalThis) {
  if (!/^AS-\d{3}$/u.test(String(token ?? ''))) return null;
  try {
    const note = readAll(environment.localStorage)[token];
    if (!note || note.token !== token) return null;
    const safe = { token, updatedAt: typeof note.updatedAt === 'string' ? note.updatedAt : '' };
    for (const field of DOCTOR_NOTE_FIELDS) {
      const value = String(note[field.key] ?? '');
      if (value.length > (field.maxLength ?? (field.type === 'number' ? 3 : 40))) return null;
      if (field.options && value && !field.options.includes(value)) return null;
      if (field.key === 'tabletDays' && value && (!/^\d{1,3}$/u.test(value) || Number(value) < 1 || Number(value) > 365)) return null;
      safe[field.key] = value;
    }
    return safe;
  } catch { return null; }
}

export function saveDoctorNote(note, environment = globalThis, now = () => new Date()) {
  if (!note || !/^AS-\d{3}$/u.test(String(note.token ?? ''))) return { ok: false, reason: 'invalid_token' };
  const safe = { token: note.token, updatedAt: now().toISOString() };
  for (const field of DOCTOR_NOTE_FIELDS) {
    const raw = String(note[field.key] ?? '');
    const limit = field.maxLength ?? (field.type === 'number' ? 3 : 40);
    if (raw.length > limit) return { ok: false, reason: 'field_too_long' };
    if (field.options && raw && !field.options.includes(raw)) return { ok: false, reason: 'invalid_option' };
    if (field.key === 'tabletDays' && raw && (!/^\d{1,3}$/u.test(raw) || Number(raw) < 1 || Number(raw) > 365)) return { ok: false, reason: 'invalid_days' };
    safe[field.key] = raw;
  }
  try {
    const next = { ...readAll(environment.localStorage), [safe.token]: safe };
    environment.localStorage.setItem(DOCTOR_NOTES_KEY, JSON.stringify(next));
    if (typeof environment.BroadcastChannel === 'function') {
      const channel = new environment.BroadcastChannel(CHANNEL_NAME);
      channel.postMessage({ type: 'doctor_note_updated', token: safe.token });
      channel.close();
    }
    return { ok: true, note: safe };
  } catch { return { ok: false, reason: 'storage_unavailable' }; }
}

export function subscribeDoctorNotes(onUpdate, environment = globalThis) {
  const update = (token) => onUpdate(token);
  const onStorage = (event) => {
    if (!event.key || event.key === DOCTOR_NOTES_KEY) update(null);
  };
  environment.addEventListener?.('storage', onStorage);
  let channel = null;
  try {
    if (typeof environment.BroadcastChannel === 'function') {
      channel = new environment.BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event) => update(event.data?.token ?? null);
    }
  } catch { channel = null; }
  return () => {
    environment.removeEventListener?.('storage', onStorage);
    channel?.close();
  };
}
