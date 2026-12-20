import { describe, expect, it } from 'vitest';
import { generateSlots, weekdayOf } from '../services/slotEngine';

const base = {
  date: '2030-01-07', // Monday
  timezone: 'Asia/Kolkata',
  workingDay: { day: 1, isOpen: true, start: '09:00', end: '11:00' },
  durationMin: 30,
  bufferMin: 0,
  intervalMin: 30,
  busy: [],
  earliestStart: new Date('2000-01-01'),
};

const ist = (hhmm: string) => new Date(`2030-01-07T${hhmm}:00+05:30`);

describe('slot engine', () => {
  it('generates slots that fit inside working hours (in business timezone)', () => {
    const slots = generateSlots(base);
    expect(slots.map((s) => s.toISOString())).toEqual(
      ['09:00', '09:30', '10:00', '10:30'].map((t) => ist(t).toISOString()),
    );
  });

  it('skips slots overlapping existing bookings, including the buffer', () => {
    const slots = generateSlots({
      ...base,
      bufferMin: 15,
      busy: [{ start: ist('10:00'), end: ist('10:45') }],
    });
    // 09:30 + 30 min + 15 min buffer = 10:15 > 10:00 -> blocked; 10:30 overlaps busy until 10:45
    expect(slots).toEqual([ist('09:00')]);
  });

  it('respects closed days and minimum notice', () => {
    expect(generateSlots({ ...base, workingDay: { ...base.workingDay, isOpen: false } })).toEqual([]);
    expect(generateSlots({ ...base, earliestStart: ist('10:15') })).toEqual([ist('10:30')]);
  });

  it('maps weekdays to 0 = Sunday', () => {
    expect(weekdayOf('2030-01-06', 'Asia/Kolkata')).toBe(0);
    expect(weekdayOf('2030-01-07', 'Asia/Kolkata')).toBe(1);
  });
});
