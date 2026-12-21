import {
  SeatRequest,
  SeatRequestEmailLinks,
  SeatRequestNotifier
} from '../../ports';
import {
  ITN_FACULTY_EMAIL,
  ITN_FACULTY_NAME,
  isItnEmail,
  isNsuStudentEmail
} from '../../domain/seat-request';
import { currentSeatRequestApproverEmail } from '../../config/env';

/**
 * Brevo/console/mock notifier for seat requests.
 *
 * Approval requests go to the configured approver inbox (ITN by default);
 * decision confirmations always go only to the requesting student's
 * @northsouth.edu address. Approval authorization remains ITN-only.
 */

export interface SeatRequestEmailMessage {
  to: string;
  subject: string;
  html: string;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function approvalSubject(request: SeatRequest): string {
  return `[Action Required] Seat Request — ${request.courseCode} Sec ${request.sectionNumber} (${request.studentId})`;
}

function approvalHtml(request: SeatRequest, links: SeatRequestEmailLinks): string {
  return [
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">`,
    `<h2 style="color:#0F2942">SmartAdvisor NSU — Full-Seat Request</h2>`,
    `<p>Assalamu Alaikum <strong>${escapeHtml(ITN_FACULTY_NAME)}</strong>,</p>`,
    `<p>A student has requested an extra seat in a full section. You are the designated approver for all seat requests.</p>`,
    `<table style="border-collapse:collapse;width:100%;font-size:14px">`,
    `<tr><td style="padding:4px 0;color:#64748b">Student</td><td style="padding:4px 0"><strong>${escapeHtml(request.studentName)}</strong></td></tr>`,
    `<tr><td style="padding:4px 0;color:#64748b">NSU ID</td><td style="padding:4px 0"><strong>${escapeHtml(request.studentId)}</strong></td></tr>`,
    `<tr><td style="padding:4px 0;color:#64748b">Course</td><td style="padding:4px 0"><strong>${escapeHtml(request.courseCode)} — Section ${escapeHtml(request.sectionNumber)}</strong></td></tr>`,
    `<tr><td style="padding:4px 0;color:#64748b">Reason</td><td style="padding:4px 0">${escapeHtml(request.reason)}</td></tr>`,
    `</table>`,
    `<p style="margin:24px 0">`,
    `<a href="${escapeHtml(links.approveUrl)}" style="background:#009688;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold;display:inline-block">Approve &amp; Auto-Enroll (1-Click)</a>`,
    `</p>`,
    `<p style="font-size:13px;color:#475569">Approving expands the section capacity by 1 seat (within the room's physical limit) and auto-enrolls the student in Supabase PostgreSQL.</p>`,
    `<p><a href="${escapeHtml(links.portalUrl)}" style="color:#0F2942">Open Faculty Portal</a></p>`,
    `<p style="font-size:12px;color:#94a3b8">Request ID: ${escapeHtml(request.id)}</p>`,
    `</div>`
  ].join('');
}

function decisionSubject(request: SeatRequest, decision: 'approved' | 'rejected'): string {
  if (decision === 'approved') {
    return `Seat Request Approved — ${request.courseCode} Sec ${request.sectionNumber}`;
  }
  return `Seat Request Update — ${request.courseCode} Sec ${request.sectionNumber}`;
}

function decisionHtml(
  request: SeatRequest,
  decision: 'approved' | 'rejected',
  links: SeatRequestEmailLinks
): string {
  const approved = decision === 'approved';
  const body = approved
    ? `<p>Good news! Your seat request has been <strong style="color:#059669">approved</strong> by ${escapeHtml(ITN_FACULTY_NAME)}.</p>` +
      `<p>An extra seat was added to the section and you have been <strong>automatically enrolled</strong> in <strong>${escapeHtml(request.courseCode)} — Section ${escapeHtml(request.sectionNumber)}</strong>. Please log in to the SmartAdvisor portal to view your updated timetable.</p>`
    : `<p>Your seat request for <strong>${escapeHtml(request.courseCode)} — Section ${escapeHtml(request.sectionNumber)}</strong> could not be approved at this time.</p>` +
      `<p>You may request another seat or contact ${escapeHtml(ITN_FACULTY_NAME)} for guidance.</p>`;

  return [
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;color:#0f172a">`,
    `<h2 style="color:#0F2942">SmartAdvisor NSU — Seat Request Update</h2>`,
    `<p>Dear <strong>${escapeHtml(request.studentName)}</strong> (${escapeHtml(request.studentId)}),</p>`,
    body,
    `<p><a href="${escapeHtml(links.portalUrl)}" style="color:#009688">Open SmartAdvisor Portal</a></p>`,
    `<p style="font-size:12px;color:#94a3b8">Request ID: ${escapeHtml(request.id)}</p>`,
    `</div>`
  ].join('');
}

/** Ensures a seat-request message can only route to allowed recipients. */
function normalizedApproverEmail(email: string): string {
  return email.trim().toLowerCase() || ITN_FACULTY_EMAIL;
}

function assertRecipient(to: string, approverEmail: string): void {
  if (!isNsuStudentEmail(to) && !isItnEmail(to) && to.trim().toLowerCase() !== approverEmail) {
    throw new Error(`Refusing to send a seat-request email to non-NSU address: ${to}`);
  }
}

export class MockSeatRequestNotifier implements SeatRequestNotifier {
  readonly messages: SeatRequestEmailMessage[] = [];

  constructor(private readonly approverEmail = currentSeatRequestApproverEmail()) {}

  async sendApprovalRequest(request: SeatRequest, links: SeatRequestEmailLinks): Promise<void> {
    this.messages.push({
      to: this.approverEmail,
      subject: approvalSubject(request),
      html: approvalHtml(request, links)
    });
  }

  async sendDecisionConfirmation(
    request: SeatRequest,
    decision: 'approved' | 'rejected',
    links: SeatRequestEmailLinks
  ): Promise<void> {
    if (!isNsuStudentEmail(request.studentEmail)) {
      throw new Error(`Refusing to send a seat-request confirmation to ${request.studentEmail}.`);
    }
    this.messages.push({
      to: request.studentEmail.trim().toLowerCase(),
      subject: decisionSubject(request, decision),
      html: decisionHtml(request, decision, links)
    });
  }
}

export class ConsoleSeatRequestNotifier implements SeatRequestNotifier {
  constructor(private readonly approverEmail = currentSeatRequestApproverEmail()) {}

  async sendApprovalRequest(request: SeatRequest, links: SeatRequestEmailLinks): Promise<void> {
    console.info(
      `[SmartAdvisor SeatRequest][DEV] approval to=${this.approverEmail} course=${request.courseCode} section=${request.sectionNumber} student=${request.studentId} approveUrl=${links.approveUrl}`
    );
  }

  async sendDecisionConfirmation(
    request: SeatRequest,
    decision: 'approved' | 'rejected',
    links: SeatRequestEmailLinks
  ): Promise<void> {
    if (!isNsuStudentEmail(request.studentEmail)) {
      throw new Error(`Refusing to send a seat-request confirmation to ${request.studentEmail}.`);
    }
    console.info(
      `[SmartAdvisor SeatRequest][DEV] decision=${decision} to=${request.studentEmail} course=${request.courseCode} section=${request.sectionNumber} portal=${links.portalUrl}`
    );
  }
}

export interface BrevoSeatRequestNotifierConfig {
  apiKey: string;
  senderEmail: string;
  senderName?: string;
  approverEmail?: string;
}

export class BrevoSeatRequestNotifier implements SeatRequestNotifier {
  private readonly endpoint = 'https://api.brevo.com/v3/smtp/email';
  private readonly approverEmail: string;

  constructor(private readonly config: BrevoSeatRequestNotifierConfig) {
    this.approverEmail = normalizedApproverEmail(config.approverEmail ?? currentSeatRequestApproverEmail());
  }

  private async send(message: SeatRequestEmailMessage): Promise<void> {
    assertRecipient(message.to, this.approverEmail);
    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        'api-key': this.config.apiKey
      },
      body: JSON.stringify({
        sender: {
          name: this.config.senderName ?? 'SmartAdvisor NSU',
          email: this.config.senderEmail
        },
        to: [{ email: message.to }],
        subject: message.subject,
        htmlContent: message.html
      })
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Brevo seat-request delivery failed (${response.status}): ${body}`);
    }
  }

  async sendApprovalRequest(request: SeatRequest, links: SeatRequestEmailLinks): Promise<void> {
    await this.send({
      to: this.approverEmail,
      subject: approvalSubject(request),
      html: approvalHtml(request, links)
    });
  }

  async sendDecisionConfirmation(
    request: SeatRequest,
    decision: 'approved' | 'rejected',
    links: SeatRequestEmailLinks
  ): Promise<void> {
    const to = request.studentEmail.trim().toLowerCase();
    if (!isNsuStudentEmail(to)) {
      throw new Error(`Refusing to send a seat-request confirmation to ${request.studentEmail}.`);
    }
    await this.send({
      to,
      subject: decisionSubject(request, decision),
      html: decisionHtml(request, decision, links)
    });
  }
}

/** Chooses the notifier from environment configuration. */
export function createSeatRequestNotifier(env: NodeJS.ProcessEnv = process.env): SeatRequestNotifier {
  const approverEmail = normalizedApproverEmail(env.SEAT_REQUEST_APPROVER_EMAIL ?? '');
  if (env.NODE_ENV === 'test' || env.SEAT_REQUEST_NOTIFIER === 'mock') {
    return new MockSeatRequestNotifier(approverEmail);
  }

  const apiKey = env.BREVO_API_KEY;
  const senderEmail = env.BREVO_SENDER_EMAIL;
  if (apiKey && senderEmail) {
    return new BrevoSeatRequestNotifier({
      apiKey,
      senderEmail,
      senderName: env.BREVO_SENDER_NAME,
      approverEmail
    });
  }

  return new ConsoleSeatRequestNotifier(approverEmail);
}

/** Renders the one-click approval result page shown in the faculty browser. */
export function renderSeatRequestDecisionPage(request: SeatRequest): string {
  const approved = request.status === 'approved';
  const title = approved ? 'Seat Request Approved' : request.status === 'rejected' ? 'Seat Request Rejected' : 'Seat Request Pending';
  const accent = approved ? '#059669' : request.status === 'rejected' ? '#dc2626' : '#d97706';
  const detail = approved
    ? `An extra seat was added to <strong>${escapeHtml(request.courseCode)} — Section ${escapeHtml(request.sectionNumber)}</strong> and <strong>${escapeHtml(request.studentName)}</strong> (${escapeHtml(request.studentId)}) has been automatically enrolled in Supabase PostgreSQL.`
    : request.status === 'rejected'
    ? `The seat request for <strong>${escapeHtml(request.studentName)}</strong> (${escapeHtml(request.studentId)}) in <strong>${escapeHtml(request.courseCode)} — Section ${escapeHtml(request.sectionNumber)}</strong> has been rejected.`
    : `The seat request is still pending review.`;

  return [
    `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>`,
    `<title>${escapeHtml(title)} — SmartAdvisor NSU</title></head>`,
    `<body style="margin:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">`,
    `<main style="max-width:560px;margin:48px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px">`,
    `<p style="color:#0F2942;font-weight:700;margin:0 0 8px">SmartAdvisor NSU</p>`,
    `<h1 style="color:${accent};margin:0 0 16px;font-size:24px">${escapeHtml(title)}</h1>`,
    `<p style="line-height:1.6">${detail}</p>`,
    `<p style="color:#64748b;font-size:13px">Request ID: ${escapeHtml(request.id)}</p>`,
    `</main></body></html>`
  ].join('');
}

export function renderSeatRequestErrorPage(message: string): string {
  return [
    `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>`,
    `<title>Seat Request Error — SmartAdvisor NSU</title></head>`,
    `<body style="margin:0;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a">`,
    `<main style="max-width:560px;margin:48px auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px">`,
    `<p style="color:#0F2942;font-weight:700;margin:0 0 8px">SmartAdvisor NSU</p>`,
    `<h1 style="color:#dc2626;margin:0 0 16px;font-size:24px">Could Not Process Seat Request</h1>`,
    `<p style="line-height:1.6">${escapeHtml(message)}</p>`,
    `</main></body></html>`
  ].join('');
}
