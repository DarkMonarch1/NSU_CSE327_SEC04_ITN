import { describe, it, expect } from 'vitest';
import { findClashes, hasClash, formatMinutes, DEFAULT_TIME_POLICY } from './schedule';
import { Meeting } from './types';

const meeting = (
  days: Meeting['days'],
  startMinutes: number,
  endMinutes: number,
  room = 'SAC 101'
): Meeting => ({ days, startMinutes, endMinutes, room });

describe('schedule clash detection', () => {
  it('reports no clash when sections meet on different days', () => {
    const clashes = findClashes([
      { courseCode: 'CSE 327', meetings: [meeting(['Sun', 'Tue'], 680, 770)] },
      { courseCode: 'CSE 311', meetings: [meeting(['Mon', 'Wed'], 680, 770)] }
    ]);

    expect(clashes).toHaveLength(0);
  });

  it('reports no clash when sections meet on the same day but different times', () => {
    const clashes = findClashes([
      { courseCode: 'CSE 327', meetings: [meeting(['Sun'], 680, 770)] },
      { courseCode: 'MAT 361', meetings: [meeting(['Sun'], 800, 890)] }
    ]);

    expect(clashes).toHaveLength(0);
  });

  it('detects an overlap on a shared day', () => {
    const clashes = findClashes([
      { courseCode: 'CSE 327', meetings: [meeting(['Sun', 'Tue'], 680, 770)] },
      { courseCode: 'MAT 361', meetings: [meeting(['Sun'], 740, 830)] }
    ]);

    expect(clashes).toHaveLength(1);
    expect(clashes[0].day).toBe('Sun');
    expect(clashes[0].courseCodeA).toBe('CSE 327');
    expect(clashes[0].courseCodeB).toBe('MAT 361');
  });

  it('treats back-to-back classes as not clashing', () => {
    const clashes = findClashes([
      { courseCode: 'CSE 327', meetings: [meeting(['Sun'], 680, 770)] },
      { courseCode: 'MAT 361', meetings: [meeting(['Sun'], 770, 860)] }
    ]);

    expect(clashes).toHaveLength(0);
  });

  it('honours a required transition gap', () => {
    const policy = { minTransitionMinutes: 10 };
    const sections = [
      { courseCode: 'CSE 327', meetings: [meeting(['Sun'], 680, 770)] },
      { courseCode: 'MAT 361', meetings: [meeting(['Sun'], 775, 860)] }
    ];

    expect(hasClash(sections, policy)).toBe(true);
    expect(hasClash(sections, DEFAULT_TIME_POLICY)).toBe(false);
  });

  it('reports each unordered pair exactly once', () => {
    const sections = [
      { courseCode: 'A', meetings: [meeting(['Sun'], 600, 700)] },
      { courseCode: 'B', meetings: [meeting(['Sun'], 600, 700)] },
      { courseCode: 'C', meetings: [meeting(['Sun'], 600, 700)] }
    ];

    // Three distinct pairs: A-B, A-C, B-C.
    expect(findClashes(sections)).toHaveLength(3);
  });

  it('handles a section with multiple meetings', () => {
    const clashes = findClashes([
      { courseCode: 'CSE 311L', meetings: [meeting(['Thu'], 580, 760, 'LIB 608')] },
      { courseCode: 'CSE 311', meetings: [meeting(['Thu'], 700, 790, 'NAC 410')] }
    ]);

    expect(clashes).toHaveLength(1);
    expect(clashes[0].day).toBe('Thu');
  });

  it('returns no clashes for fewer than two sections', () => {
    expect(findClashes([])).toHaveLength(0);
    expect(findClashes([{ courseCode: 'A', meetings: [meeting(['Sun'], 600, 700)] }])).toHaveLength(0);
  });
});

describe('formatMinutes', () => {
  it('formats morning, noon, and evening times', () => {
    expect(formatMinutes(680)).toBe('11:20 AM');
    expect(formatMinutes(720)).toBe('12:00 PM');
    expect(formatMinutes(800)).toBe('01:20 PM');
    expect(formatMinutes(0)).toBe('12:00 AM');
  });
});
