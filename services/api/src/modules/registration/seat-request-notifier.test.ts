import { describe, it, expect } from 'vitest';
import {
  MockSeatRequestNotifier,
  createSeatRequestNotifier
} from './seat-request-notifier';
import { ITN_FACULTY_EMAIL } from '../../domain/seat-request';
import type { SeatRequest } from '../../ports';

const sampleRequest = (overrides: Partial<SeatRequest> = {}): SeatRequest => ({
  id: 'sr_test',
  studentId: '2412159042',
  studentEmail: 'jihanur.ratul.241@northsouth.edu',
  studentName: 'Jihanur Rahman Ratul',
  sectionId: 'CSE327-03',
  courseCode: 'CSE 327',
  sectionNumber: '03',
  facultyEmail: 'nova.ahmed@northsouth.edu',
  facultyName: 'Dr. Nova Ahmed',
  reason: 'Graduating senior; CSE 327 is the last core requirement.',
  status: 'pending',
  approvalToken: 'token-abc',
  createdAt: '2026-12-18T10:00:00.000Z',
  ...overrides
});

const links = {
  approveUrl: 'https://api.example.com/api/faculty/seat-requests/approve-link?token=token-abc',
  portalUrl: 'https://web.example.com/faculty/exceptions'
};

describe('seat-request notifier routing', () => {
  it('routes approval requests exclusively to ITN even if a request names another faculty member', async () => {
    const notifier = new MockSeatRequestNotifier();
    await notifier.sendApprovalRequest(sampleRequest(), links);

    expect(notifier.messages).toHaveLength(1);
    expect(notifier.messages[0].to).toBe(ITN_FACULTY_EMAIL);
    expect(notifier.messages[0].to).not.toBe('nova.ahmed@northsouth.edu');
    expect(notifier.messages[0].html).toContain('Jihanur Rahman Ratul');
    expect(notifier.messages[0].html).toContain('2412159042');
    expect(notifier.messages[0].html).toContain('CSE 327');
    expect(notifier.messages[0].html).toContain('Graduating senior');
    expect(notifier.messages[0].html).toContain(links.approveUrl);
    expect(notifier.messages[0].html).toContain(links.portalUrl);
  });

  it('sends decision confirmations only to the student @northsouth.edu address', async () => {
    const notifier = new MockSeatRequestNotifier();
    await notifier.sendDecisionConfirmation(sampleRequest({ status: 'approved' }), 'approved', links);

    expect(notifier.messages[0].to).toBe('jihanur.ratul.241@northsouth.edu');
    expect(notifier.messages[0].subject).toContain('Approved');

    await expect(
      notifier.sendDecisionConfirmation(sampleRequest({ studentEmail: 'someone@gmail.com' }), 'rejected', links)
    ).rejects.toThrow(/Refusing/);
  });

  it('uses the mock notifier in test environments', () => {
    expect(createSeatRequestNotifier({ NODE_ENV: 'test' })).toBeInstanceOf(MockSeatRequestNotifier);
  });

  it('uses a configured approval inbox while keeping student confirmations routed to the student', async () => {
    const notifier = createSeatRequestNotifier({
      NODE_ENV: 'test',
      SEAT_REQUEST_APPROVER_EMAIL: 'seat-approvals@northsouth.edu'
    }) as MockSeatRequestNotifier;
    await notifier.sendApprovalRequest(sampleRequest(), links);
    await notifier.sendDecisionConfirmation(sampleRequest(), 'approved', links);

    expect(notifier.messages[0].to).toBe('seat-approvals@northsouth.edu');
    expect(notifier.messages[1].to).toBe('jihanur.ratul.241@northsouth.edu');
  });

  it('falls back to ITN when the approval inbox setting is blank or absent', async () => {
    for (const env of [
      { NODE_ENV: 'test' },
      { NODE_ENV: 'test', SEAT_REQUEST_APPROVER_EMAIL: '  ' }
    ]) {
      const notifier = createSeatRequestNotifier(env) as MockSeatRequestNotifier;
      await notifier.sendApprovalRequest(sampleRequest(), links);
      expect(notifier.messages[0].to).toBe(ITN_FACULTY_EMAIL);
    }
  });
});
