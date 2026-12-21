import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  addDaysToUtcDateInput,
  formatCurrency,
  formatINR,
  formatUTCDate,
  formatUTCDateTime,
  resolveMediaUrl,
  toUtcDateInputValue,
} from '../src/utils/formatters.js';
import { getSafeNextPath, resolvePostAuthPath } from '../src/utils/authRedirect.js';
import { clearBookingDraft, loadBookingDraft, saveBookingDraft } from '../src/utils/offlineDrafts.js';

describe('Frontend formatters utility', () => {
  it('formats INR amounts consistently and guards non-finite inputs', () => {
    assert.equal(formatINR(5000), '₹5,000');
    assert.equal(formatINR(1999.5), '₹1,999.50');
    assert.equal(formatINR('not-a-number'), '₹0');
    assert.equal(formatCurrency, formatINR);
  });

  it('formats UTC dates and date-input arithmetic cleanly', () => {
    const formatted = formatUTCDate('2026-12-20T09:00:00.000Z');
    assert.ok(formatted.includes('20'));
    assert.ok(formatted.includes('2026'));

    const formattedWithTime = formatUTCDateTime('2026-12-20T09:30:00.000Z');
    assert.ok(formattedWithTime.includes('UTC'));

    assert.equal(formatUTCDate('invalid-date'), '—');
    assert.equal(toUtcDateInputValue(new Date('2026-12-20T23:50:00.000Z')), '2026-12-20');
    assert.equal(addDaysToUtcDateInput('2026-12-30', 3), '2027-01-02');
  });

  it('resolves backend /api/ media paths without altering external URLs', () => {
    assert.equal(resolveMediaUrl('/api/uploads/fleet/test.jpg'), 'http://localhost:5000/api/uploads/fleet/test.jpg');
    assert.equal(resolveMediaUrl('https://cdn.example.com/car.jpg'), 'https://cdn.example.com/car.jpg');
    assert.equal(resolveMediaUrl(''), '');
  });
});

describe('Frontend authRedirect utility', () => {
  it('allows safe relative paths and blocks open redirects or auth loops', () => {
    assert.equal(getSafeNextPath('/booking?car=123'), '/booking?car=123');
    assert.equal(getSafeNextPath('//evil.example/phish'), '');
    assert.equal(getSafeNextPath('https://evil.example'), '');
    assert.equal(getSafeNextPath('/login'), '');
    assert.equal(getSafeNextPath('/signup?next=/dashboard'), '');
  });

  it('routes admins to /admin and customers to /dashboard by default', () => {
    assert.equal(resolvePostAuthPath('', { role: 'admin' }), '/admin');
    assert.equal(resolvePostAuthPath('', { role: 'customer' }), '/dashboard');
    assert.equal(resolvePostAuthPath('/my-bookings', { role: 'customer' }), '/my-bookings');
  });
});

describe('Frontend offlineDrafts utility', () => {
  it('saves, loads, and clears booking drafts in storage', () => {
    const store = new Map();
    const mockStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, v),
      removeItem: (k) => store.delete(k),
    };

    assert.equal(saveBookingDraft({ vehicleId: 'car-1', pickupLocation: 'Ludhiana Hub' }, mockStorage), true);
    const loaded = loadBookingDraft(mockStorage);
    assert.equal(loaded.vehicleId, 'car-1');
    assert.equal(loaded.pickupLocation, 'Ludhiana Hub');
    assert.ok(loaded.savedAt);

    assert.equal(clearBookingDraft(mockStorage), true);
    assert.equal(loadBookingDraft(mockStorage), null);
  });
});
