import { describe, it, expect } from 'vitest';
import { createInMemoryStore } from '../../adapters/in-memory';
import { InMemoryEventBus } from '../../adapters/event-bus-in-memory';
import { SEED_SECTIONS } from '../../seed/catalog';
import { SectionCapacityService } from './section-capacity.service';
import { CapacityError, NotFoundError, ValidationError } from '../../ports';
import { Event } from '../../ports/event-bus';
import { Section } from '../../domain/types';

const setup = (sections = SEED_SECTIONS) => {
  const store = createInMemoryStore({ sections });
  const eventBus = new InMemoryEventBus();
  void eventBus.start();
  const events: Event[] = [];
  eventBus.subscribe(/.*/, (event) => events.push(event));
  const service = new SectionCapacityService(store.sections, eventBus);
  return { store, service, events };
};

describe('SectionCapacityService', () => {
  it('expands a standard classroom with seatsToAdd up to 55 and broadcasts SSE', async () => {
    const { store, service, events } = setup();
    const updated = await service.expandCapacity('CSE327-01', { seatsToAdd: 15 });

    expect(updated.capacity).toBe(55);
    expect(updated.maxRoomCapacity).toBe(55);
    expect(updated.availableSeats).toBe(27);
    expect((await store.sections.findSection('CSE327-01'))?.capacity).toBe(55);

    const capacityEvent = events.find((event) => event.type === 'capacity-update');
    expect(capacityEvent).toBeDefined();
    expect(capacityEvent?.payload.capacity).toBe(55);
    expect(capacityEvent?.payload.sectionId).toBe('CSE327-01');
  });

  it('accepts an absolute newCapacity within bounds', async () => {
    const { service } = setup();
    const updated = await service.expandCapacity('CSE327-01', { newCapacity: 50 });
    expect(updated.capacity).toBe(50);
  });

  it('enforces room-aware ceilings (lab 38, standard 55, lecture 90, auditorium 120)', async () => {
    const customSections: Section[] = [
      ...SEED_SECTIONS,
      {
        ...SEED_SECTIONS[2],
        id: 'HALL-90',
        capacity: 60,
        enrolled: 55,
        meetings: [{ days: ['Sun'], startMinutes: 800, endMinutes: 890, room: 'SAC 201' }]
      },
      {
        ...SEED_SECTIONS[2],
        id: 'AUD-120',
        capacity: 80,
        enrolled: 80,
        meetings: [{ days: ['Sun'], startMinutes: 800, endMinutes: 890, room: 'AUD' }]
      }
    ];
    const { service } = setup(customSections);

    // Lab section CSE311L-02 (LIB 608): max 38
    expect((await service.expandCapacity('CSE311L-02', { newCapacity: 38 })).maxRoomCapacity).toBe(38);
    await expect(
      service.expandCapacity('CSE311L-02', { newCapacity: 40 })
    ).rejects.toThrow(CapacityError);

    // Standard room max 55
    await expect(
      service.expandCapacity('CSE327-01', { newCapacity: 56 })
    ).rejects.toThrow(CapacityError);

    // Large hall max 90
    expect((await service.expandCapacity('HALL-90', { newCapacity: 90 })).capacity).toBe(90);
    await expect(
      service.expandCapacity('HALL-90', { newCapacity: 91 })
    ).rejects.toThrow(CapacityError);

    // Auditorium max 120
    expect((await service.expandCapacity('AUD-120', { newCapacity: 120 })).capacity).toBe(120);
    await expect(
      service.expandCapacity('AUD-120', { seatsToAdd: 41 })
    ).rejects.toThrow(CapacityError);
  });

  it('rejects targets below current enrollment', async () => {
    const { service } = setup();
    // CSE327-01: enrolled 28
    await expect(
      service.expandCapacity('CSE327-01', { newCapacity: 27 })
    ).rejects.toThrow(CapacityError);
  });

  it('rejects malformed numeric input with ValidationError', async () => {
    const { service } = setup();
    await expect(service.expandCapacity('CSE327-01', {})).rejects.toThrow(ValidationError);
    await expect(
      service.expandCapacity('CSE327-01', { newCapacity: 42.5 })
    ).rejects.toThrow(ValidationError);
    await expect(
      service.expandCapacity('CSE327-01', { seatsToAdd: 'abc' })
    ).rejects.toThrow(ValidationError);
  });

  it('throws NotFoundError for an unknown section', async () => {
    const { service } = setup();
    await expect(
      service.expandCapacity('NOPE-99', { newCapacity: 40 })
    ).rejects.toThrow(NotFoundError);
  });
});
