import { describe, it, expect } from 'vitest';
import {
  ROOM_MAX_AUDITORIUM,
  ROOM_MAX_LAB,
  ROOM_MAX_LECTURE,
  ROOM_MAX_STANDARD,
  classifyRoom,
  resolveMaxRoomCapacity,
  resolveSectionMaxRoomCapacity
} from './room-capacity';

describe('room-capacity resolver', () => {
  it('classifies standard classrooms and enforces the 55-seat ceiling', () => {
    expect(classifyRoom({ courseCode: 'CSE 327', room: 'SAC 415', capacity: 40 })).toBe('standard');
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 327', room: 'SAC 415', capacity: 40 })).toBe(
      ROOM_MAX_STANDARD
    );
  });

  it('classifies lab rooms and lab courses into the 35-40 seat band', () => {
    expect(classifyRoom({ courseCode: 'CSE 311L', room: 'LIB 608', capacity: 35 })).toBe('lab');
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 311L', room: 'LIB 608', capacity: 35 })).toBe(
      ROOM_MAX_LAB
    );
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 311', room: 'LIB 304L', capacity: 30 })).toBe(
      ROOM_MAX_LAB
    );
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 311L', room: 'LIB 608', capacity: 40 })).toBe(40);
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 311L', room: 'LIB 608', capacity: 60 })).toBe(40);
  });

  it('classifies lecture halls at 90 and auditoriums at 120', () => {
    for (const room of ['SAC 201', 'SAC 301', 'NAC 514', 'NAC 614']) {
      expect(classifyRoom({ courseCode: 'CSE 101', room, capacity: 40 })).toBe('lecture');
      expect(resolveMaxRoomCapacity({ courseCode: 'CSE 101', room, capacity: 40 })).toBe(
        ROOM_MAX_LECTURE
      );
    }

    expect(classifyRoom({ courseCode: 'CSE 101', room: 'AUD', capacity: 40 })).toBe('auditorium');
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 101', room: 'AUD', capacity: 40 })).toBe(
      ROOM_MAX_AUDITORIUM
    );
    expect(
      resolveMaxRoomCapacity({ courseCode: 'CSE 101', room: 'Main Auditorium', capacity: 100 })
    ).toBe(ROOM_MAX_AUDITORIUM);
  });

  it('treats sections already above 55 seats as lecture halls without lowering them', () => {
    expect(classifyRoom({ courseCode: 'CSE 101', room: 'SAC 400', capacity: 70 })).toBe('lecture');
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 101', room: 'SAC 400', capacity: 70 })).toBe(
      ROOM_MAX_LECTURE
    );
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 101', room: 'SAC 400', capacity: 110 })).toBe(
      110
    );
    expect(resolveMaxRoomCapacity({ courseCode: 'CSE 101', room: 'SAC 400', capacity: 150 })).toBe(
      ROOM_MAX_AUDITORIUM
    );
  });

  it('resolves a section ceiling from its first meeting room', () => {
    expect(
      resolveSectionMaxRoomCapacity({
        courseCode: 'CSE 311L',
        capacity: 35,
        meetings: [{ days: ['Thu'], startMinutes: 580, endMinutes: 760, room: 'LIB 608' }]
      })
    ).toBe(ROOM_MAX_LAB);

    expect(
      resolveSectionMaxRoomCapacity({
        courseCode: 'CSE 327',
        capacity: 40,
        meetings: [{ days: ['Sun', 'Tue'], startMinutes: 800, endMinutes: 890, room: 'SAC 201' }]
      })
    ).toBe(ROOM_MAX_LECTURE);

    expect(
      resolveSectionMaxRoomCapacity({
        courseCode: 'CSE 327',
        capacity: 40,
        meetings: []
      })
    ).toBe(ROOM_MAX_STANDARD);
  });
});
