import { describe, it, expect } from 'vitest';
import { createInMemoryStore } from '../../adapters/in-memory';
import { InMemoryEventBus } from '../../adapters/event-bus-in-memory';
import { SEED_COURSES, SEED_SECTIONS, SEED_STUDENTS } from '../../seed/catalog';
import { RegistrationService, AcceptingGateway } from './registration.service';
import { SeatRequestService } from './seat-request.service';
import { MockSeatRequestNotifier } from './seat-request-notifier';
import { CapacityError, NotFoundError, ValidationError } from '../../ports';
import { ITN_FACULTY_EMAIL, ITN_FACULTY_NAME } from '../../domain/seat-request';
import { Event } from '../../ports/event-bus';

const NOW = new Date('2026-12-18T10:00:00.000Z');

const setup = (sections = SEED_SECTIONS, approverEmail?: string) => {
  const store = createInMemoryStore({
    courses: SEED_COURSES,
    sections,
    records: SEED_STUDENTS
  });
  const eventBus = new InMemoryEventBus();
  void eventBus.start();
  const events: Event[] = [];
  eventBus.subscribe(/.*/, (event) => {
    events.push(event);
  });

  const notifier = new MockSeatRequestNotifier(approverEmail);
  const registration = new RegistrationService(
    store.courses,
    store.sections,
    store.students,
    store.seatEvents,
    new AcceptingGateway(),
    () => NOW,
    eventBus,
    store.registrations
  );
  const service = new SeatRequestService(
    store.sections,
    store.seatRequests,
    registration,
    notifier,
    eventBus,
    {
      apiPublicUrl: 'https://api.smartadvisor.test',
      webPublicUrl: 'https://smartadvisor.test',
      approverEmail,
      now: () => NOW
    }
  );

  return { store, eventBus, events, notifier, service };
};

const input = {
  studentId: '2412159042',
  studentEmail: 'jihanur.ratul.241@northsouth.edu',
  studentName: 'Jihanur Rahman Ratul',
  sectionId: 'CSE327-03',
  reason: 'Graduating senior; need CSE 327 to graduate.'
};

describe('SeatRequestService', () => {
  it('creates a pending request with a secure token, emails ITN and emits SSE', async () => {
    const { store, notifier, service, events } = setup();

    const { request, alreadyPending } = await service.createRequest(input);

    expect(alreadyPending).toBe(false);
    expect(request.status).toBe('pending');
    expect(request.approvalToken).toMatch(/^[a-f0-9]{48}$/);
    expect(request.facultyEmail).toBe(ITN_FACULTY_EMAIL);
    expect(request.facultyName).toBe(ITN_FACULTY_NAME);
    expect((await store.seatRequests.findById(request.id))?.status).toBe('pending');

    expect(notifier.messages).toHaveLength(1);
    expect(notifier.messages[0].to).toBe(ITN_FACULTY_EMAIL);
    expect(notifier.messages[0].html).toContain('approve-link?token=');
    expect(notifier.messages[0].html).toContain(
      `https://smartadvisor.test/faculty/exceptions`
    );

    const createdEvent = events.find((event) => event.type === 'seat_request_created');
    expect(createdEvent).toBeDefined();
    expect(createdEvent?.payload.sectionId).toBe('CSE327-03');
    expect(createdEvent?.payload).not.toHaveProperty('approvalToken');
  });

  it('records and emails the configured approval inbox without changing ITN identity', async () => {
    const configuredInbox = 'seat-approvals@northsouth.edu';
    const { service, notifier } = setup(SEED_SECTIONS, configuredInbox);
    const { request } = await service.createRequest(input);

    expect(request.facultyEmail).toBe(configuredInbox);
    expect(request.facultyName).toBe(ITN_FACULTY_NAME);
    expect(notifier.messages[0].to).toBe(configuredInbox);
  });

  it('refuses requests for sections with open seats and archived sections', async () => {
    const { store, service } = setup();
    await expect(
      service.createRequest({ ...input, sectionId: 'CSE327-01' })
    ).rejects.toThrow(ValidationError);

    await store.sections.upsertSections([
      {
        ...SEED_SECTIONS[0],
        id: 'ARCHIVED-01',
        isArchived: true,
        archivedNote: 'Archived ITN reference'
      }
    ]);
    await expect(
      service.createRequest({ ...input, sectionId: 'ARCHIVED-01' })
    ).rejects.toThrow(/Archived/);
  });

  it('deduplicates an existing pending request and skips a second email', async () => {
    const { notifier, service } = setup();
    const first = await service.createRequest(input);
    const second = await service.createRequest(input);

    expect(second.alreadyPending).toBe(true);
    expect(second.request.id).toBe(first.request.id);
    expect(notifier.messages).toHaveLength(1);
  });

  it('approves: increments capacity by 1, auto-enrolls in Postgres adapter, persists receipt, confirms student', async () => {
    const { store, notifier, service, events } = setup();
    const { request } = await service.createRequest(input);

    const result = await service.decide(request.id, 'approved');

    expect(result.request.status).toBe('approved');
    expect(result.request.resolvedAt).toBe(NOW.toISOString());
    expect(result.receipt?.sections.map((section) => section.id)).toEqual(['CSE327-03']);
    expect(result.receipt?.sections[0].enrolled).toBe(41);

    const section = await store.sections.findSection('CSE327-03');
    expect(section?.capacity).toBe(41);
    expect(section?.enrolled).toBe(41);

    const receipts = await store.registrations.listForStudent('2412159042');
    expect(receipts).toHaveLength(1);
    expect(receipts[0].sectionIds).toEqual(['CSE327-03']);

    expect(notifier.messages).toHaveLength(2);
    expect(notifier.messages[1].to).toBe(input.studentEmail);
    expect(notifier.messages[1].subject).toContain('Approved');

    const resolvedEvent = events.find((event) => event.type === 'seat_request_resolved');
    expect(resolvedEvent?.payload.status).toBe('approved');
    expect(resolvedEvent?.payload).not.toHaveProperty('approvalToken');
    expect(events.some((event) => event.type === 'capacity-update')).toBe(true);
    expect(events.some((event) => event.type === 'seat-update')).toBe(true);
  });

  it('approves via the emailed token link', async () => {
    const { store, service } = setup();
    const { request } = await service.createRequest(input);

    const result = await service.decideByToken(request.approvalToken, 'approved');
    expect(result.request.id).toBe(request.id);
    expect(result.request.status).toBe('approved');
    expect((await store.sections.findSection('CSE327-03'))?.enrolled).toBe(41);

    await expect(service.decideByToken('not-a-real-token', 'approved')).rejects.toThrow(
      NotFoundError
    );
  });

  it('rejects without changing capacity or enrollment and still confirms the student', async () => {
    const { store, notifier, service, events } = setup();
    const { request } = await service.createRequest(input);

    const result = await service.decide(request.id, 'rejected');

    expect(result.request.status).toBe('rejected');
    expect(result.receipt).toBeUndefined();
    const section = await store.sections.findSection('CSE327-03');
    expect(section?.capacity).toBe(40);
    expect(section?.enrolled).toBe(40);
    expect(await store.registrations.listForStudent('2412159042')).toHaveLength(0);
    expect(notifier.messages[1].to).toBe(input.studentEmail);
    expect(notifier.messages[1].subject).toContain('Update');
    expect(events.some((event) => event.type === 'seat_request_resolved')).toBe(true);
  });

  it('is idempotent for the same decision and rejects a conflicting resolution', async () => {
    const { notifier, service } = setup();
    const { request } = await service.createRequest(input);

    const first = await service.decide(request.id, 'approved');
    const second = await service.decide(request.id, 'approved');
    expect(second.request.status).toBe('approved');
    expect(second.receipt).toBeUndefined();
    expect(first.request.status).toBe('approved');
    expect(notifier.messages).toHaveLength(2); // one approval + one confirmation

    await expect(service.decide(request.id, 'rejected')).rejects.toThrow(ValidationError);
  });

  it('stops approval when the room physical limit is already reached', async () => {
    const maxedSection = {
      ...SEED_SECTIONS[2],
      id: 'CSE327-MAX',
      capacity: 55,
      enrolled: 55,
      meetings: [{ days: ['Sun', 'Tue'], startMinutes: 800, endMinutes: 890, room: 'SAC 415' }]
    };
    const { store, service, notifier } = setup([maxedSection]);
    const { request } = await service.createRequest({ ...input, sectionId: 'CSE327-MAX' });

    await expect(service.decide(request.id, 'approved')).rejects.toThrow(CapacityError);

    const stored = await store.seatRequests.findById(request.id);
    expect(stored?.status).toBe('pending');
    const section = await store.sections.findSection('CSE327-MAX');
    expect(section?.capacity).toBe(55);
    expect(section?.enrolled).toBe(55);
    expect(notifier.messages).toHaveLength(1); // no confirmation email yet
  });
});
