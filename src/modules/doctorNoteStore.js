import { DOCTOR_NOTE_FIELDS } from '../data/doctorNoteSchema.js';

const CHANNEL_NAME = 'awaaz-saathi.doctorNotes';
const MESSAGE_KEYS = ['type', 'version', 'note'];
export const LEGACY_DOCTOR_NOTES_KEY = 'awaaz-saathi.doctorNotes.v1';

export function clearLegacyDoctorNotes(environment = globalThis) {
  try { environment.localStorage?.removeItem?.(LEGACY_DOCTOR_NOTES_KEY); return true; }
  catch { return false; }
}

export function validateDoctorNote(note) {
  if (!note || typeof note !== 'object' || Array.isArray(note)) return null;
  if (typeof note.token !== 'string' || !/^AS-\d{3}$/u.test(note.token)) return null;
  if (typeof note.updatedAt !== 'string' || note.updatedAt.length > 30
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/u.test(note.updatedAt)) return null;
  const allowedKeys = new Set(['token', 'updatedAt', ...DOCTOR_NOTE_FIELDS.map((field) => field.key)]);
  if (Object.keys(note).some((key) => !allowedKeys.has(key))) return null;
  const safe = { token: note.token, updatedAt: note.updatedAt };
  for (const field of DOCTOR_NOTE_FIELDS) {
    if (!Object.hasOwn(note, field.key)) return null;
    const value = note[field.key];
    if (typeof value !== 'string') return null;
    const limit = field.maxLength ?? (field.type === 'number' ? 3 : 40);
    if (value.length > limit) return null;
    if (field.options && value && !field.options.includes(value)) return null;
    if (field.key === 'tabletDays' && value && (!/^\d{1,3}$/u.test(value) || Number(value) < 1 || Number(value) > 365)) return null;
    safe[field.key] = value;
  }
  return safe;
}

function publishNote(note, environment) {
  if (typeof environment.BroadcastChannel !== 'function') return false;
  try {
    const channel = new environment.BroadcastChannel(CHANNEL_NAME);
    channel.postMessage({ type: 'doctor_note_update', version: 1, note });
    channel.close();
    return true;
  } catch { return false; }
}

export function saveDoctorNote(note, environment = globalThis, now = () => new Date()) {
  const candidate = { ...note, updatedAt: now().toISOString() };
  const safe = validateDoctorNote(candidate);
  if (!safe) return { ok: false, reason: 'invalid_note' };
  if (!publishNote(safe, environment)) return { ok: false, reason: 'cross_tab_unavailable' };
  return { ok: true, note: safe };
}

export function subscribeDoctorNotes(onUpdate, environment = globalThis) {
  if (typeof environment.BroadcastChannel !== 'function') return () => {};
  let channel;
  try {
    channel = new environment.BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event) => {
      const data = event?.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) return;
      if (Object.keys(data).length !== MESSAGE_KEYS.length || MESSAGE_KEYS.some((key) => !Object.hasOwn(data, key))) return;
      if (data.type !== 'doctor_note_update' || data.version !== 1) return;
      const note = validateDoctorNote(data.note);
      if (note) onUpdate(note);
    };
  } catch { channel = null; }
  return () => channel?.close();
}
