const DRAFT_STORAGE_KEY = 'autosphere_booking_draft_v1';

export function saveBookingDraft(draft, storage = globalThis?.localStorage) {
  if (!storage || !draft || typeof draft !== 'object') return false;
  try {
    storage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({
        ...draft,
        savedAt: new Date().toISOString(),
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function loadBookingDraft(storage = globalThis?.localStorage) {
  if (!storage) return null;
  try {
    const raw = storage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function clearBookingDraft(storage = globalThis?.localStorage) {
  if (!storage) return false;
  try {
    storage.removeItem(DRAFT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
