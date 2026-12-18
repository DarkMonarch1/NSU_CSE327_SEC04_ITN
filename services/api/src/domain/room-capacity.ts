import { Section } from './types';

/**
 * Room-aware physical capacity resolver.
 *
 * NSU rooms fall into three practical fire-code tiers:
 *   1. Labs (LIB/SAC/NAC rooms ending in L, or lab courses such as CSE 311L):
 *      35-40 seats. We use 38 as the default ceiling so most labs can absorb a
 *      small surge without exceeding the physical bench count.
 *   2. Standard classrooms: 45-55 seats. Default ceiling 55.
 *   3. Large lecture halls / auditoriums: 70-120 seats. Listed halls (SAC 201,
 *      SAC 301, NAC 514, NAC 614), rooms named AUD, and sections whose existing
 *      capacity is already above 55 all resolve here.
 *
 * The resolver is pure so both the catalog view and the capacity-expansion
 * use-case enforce the exact same limit.
 */

export type RoomKind = 'lab' | 'standard' | 'lecture' | 'auditorium';

export const ROOM_MAX_LAB = 38;
export const ROOM_MAX_STANDARD = 55;
export const ROOM_MAX_LECTURE = 90;
export const ROOM_MAX_AUDITORIUM = 120;

const LARGE_HALL_ROOMS = new Set(['SAC 201', 'SAC 301', 'NAC 514', 'NAC 614']);

export interface RoomCapacityInput {
  courseCode: string;
  room?: string | null;
  capacity?: number;
}

function normalizeRoom(room?: string | null): string {
  return String(room ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

function normalizeCourseCode(courseCode: string): string {
  return String(courseCode ?? '')
    .replace(/[-\s]+/g, '')
    .toUpperCase();
}

export function classifyRoom(input: RoomCapacityInput): RoomKind {
  const room = normalizeRoom(input.room);
  const compactRoom = room.replace(/\s+/g, '');
  const courseCode = normalizeCourseCode(input.courseCode);

  const isLabCourse = /L$/.test(courseCode);
  const isLabRoom =
    compactRoom.endsWith('L') ||
    /\bLAB(?:ORATORY)?\b/.test(room) ||
    /(?:^|\s)(?:LIB|SAC|NAC)\s*\d+\s*L$/.test(room);

  if (isLabCourse || isLabRoom) return 'lab';

  if (/\bAUD(?:ITORIUM)?\b/.test(room)) return 'auditorium';
  if (LARGE_HALL_ROOMS.has(room)) return 'lecture';
  if (Number(input.capacity ?? 0) > ROOM_MAX_STANDARD) return 'lecture';

  return 'standard';
}

export function resolveMaxRoomCapacity(input: RoomCapacityInput): number {
  const kind = classifyRoom(input);
  const existing = Math.max(0, Number(input.capacity ?? 0));

  switch (kind) {
    case 'lab':
      // Keep the ceiling inside the 35-40 lab band while never dropping below
      // an already-existing legal capacity.
      return Math.min(40, Math.max(ROOM_MAX_LAB, Math.min(existing, 40)));
    case 'auditorium':
      return ROOM_MAX_AUDITORIUM;
    case 'lecture':
      // Large halls default to 90 and may go up to 120 if the source record
      // already proves a bigger room.
      return Math.min(ROOM_MAX_AUDITORIUM, Math.max(ROOM_MAX_LECTURE, existing));
    case 'standard':
    default:
      return ROOM_MAX_STANDARD;
  }
}

export function resolveSectionMaxRoomCapacity(
  section: Pick<Section, 'courseCode' | 'capacity' | 'meetings'>
): number {
  const room = section.meetings?.[0]?.room ?? '';
  return resolveMaxRoomCapacity({
    courseCode: section.courseCode,
    room,
    capacity: section.capacity
  });
}
