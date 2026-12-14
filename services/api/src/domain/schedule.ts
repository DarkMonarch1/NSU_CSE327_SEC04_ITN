import { Meeting, DayCode } from './types';

/** Tunable policy knobs, injected rather than hardcoded so they are testable. */
export interface TimePolicy {
  /** Minimum transition gap required between consecutive classes, in minutes. */
  minTransitionMinutes: number;
}

export const DEFAULT_TIME_POLICY: TimePolicy = { minTransitionMinutes: 0 };

export interface Clash {
  courseCodeA: string;
  courseCodeB: string;
  day: DayCode;
  message: string;
}

/** A section reduced to what clash detection needs. */
export interface ScheduledSection {
  courseCode: string;
  meetings: Meeting[];
}

function pad(meeting: Meeting, minutes: number): Meeting {
  return {
    ...meeting,
    startMinutes: meeting.startMinutes - minutes,
    endMinutes: meeting.endMinutes + minutes
  };
}

function sharedDay(a: Meeting, b: Meeting): DayCode | undefined {
  return a.days.find((day) => b.days.includes(day));
}

function timeRangesOverlap(a: Meeting, b: Meeting): boolean {
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}

/** Returns every clashing meeting pair between two sections. */
function clashesBetween(a: ScheduledSection, b: ScheduledSection, policy: TimePolicy): Clash[] {
  const clashes: Clash[] = [];

  for (const ma of a.meetings) {
    for (const mb of b.meetings) {
      const day = sharedDay(ma, mb);
      if (!day) continue;
      const paddedA = pad(ma, policy.minTransitionMinutes);
      const paddedB = pad(mb, policy.minTransitionMinutes);
      if (!timeRangesOverlap(paddedA, paddedB)) continue;
      clashes.push({
        courseCodeA: a.courseCode,
        courseCodeB: b.courseCode,
        day,
        message: `${a.courseCode} and ${b.courseCode} overlap on ${day}`
      });
    }
  }

  return clashes;
}

/**
 * Finds timetable clashes across a set of sections.
 *
 * Two sections clash when any of their meetings overlap in time on a day they
 * share. Every unordered pair is compared exactly once, so a clash between A
 * and B is reported once, attributed to A then B.
 */
export function findClashes(
  sections: readonly ScheduledSection[],
  policy: TimePolicy = DEFAULT_TIME_POLICY
): Clash[] {
  const clashes: Clash[] = [];

  for (let i = 0; i < sections.length; i += 1) {
    for (let j = i + 1; j < sections.length; j += 1) {
      clashes.push(...clashesBetween(sections[i], sections[j], policy));
    }
  }

  return clashes;
}

export function hasClash(
  sections: readonly ScheduledSection[],
  policy: TimePolicy = DEFAULT_TIME_POLICY
): boolean {
  return findClashes(sections, policy).length > 0;
}

export function formatMinutes(totalMinutes: number): string {
  const hours24 = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`;
}
