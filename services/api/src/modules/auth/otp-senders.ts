import { OtpSender } from '../../ports';

/** Local development sender: prints the OTP to the API console. */
export class ConsoleOtpSender implements OtpSender {
  async sendOtp(delivery: { to: string; code: string; requestId: string }): Promise<void> {
    console.info(
      `[SmartAdvisor OTP][DEV] request=${delivery.requestId} to=${delivery.to} code=${delivery.code}`
    );
  }
}

/** CI/test sender: stores the last delivery in memory, never logs secrets. */
export class MockOtpSender implements OtpSender {
  readonly deliveries: { to: string; code: string; requestId: string }[] = [];

  async sendOtp(delivery: { to: string; code: string; requestId: string }): Promise<void> {
    this.deliveries.push({ ...delivery });
  }

  lastCode(): string | undefined {
    return this.deliveries.at(-1)?.code;
  }
}

export interface BrevoConfig {
  apiKey: string;
  senderEmail: string;
  senderName?: string;
}

/**
 * Brevo transactional email sender using the HTTPS REST API.
 *
 * No SMTP ports and no custom domain required — suitable for free cloud hosts.
 */
export class BrevoOtpSender implements OtpSender {
  private readonly endpoint = 'https://api.brevo.com/v3/smtp/email';

  constructor(private readonly config: BrevoConfig) {}

  async sendOtp(delivery: {
    to: string;
    code: string;
    expiresAt: string;
    requestId: string;
  }): Promise<void> {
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
        to: [{ email: delivery.to }],
        subject: 'Your SmartAdvisor NSU verification code',
        htmlContent:
          `<p>Your SmartAdvisor NSU verification code is:</p>` +
          `<h2 style="letter-spacing:4px">${delivery.code}</h2>` +
          `<p>This code expires at ${delivery.expiresAt}.</p>` +
          `<p>If you did not request this code, you can ignore this email.</p>`
      })
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Brevo OTP delivery failed (${response.status}): ${body}`);
    }
  }
}

/** Chooses the sender from environment configuration. */
export function createOtpSender(env: NodeJS.ProcessEnv = process.env): OtpSender {
  if (env.NODE_ENV === 'test' || env.OTP_SENDER === 'mock') return new MockOtpSender();

  const apiKey = env.BREVO_API_KEY;
  const senderEmail = env.BREVO_SENDER_EMAIL;

  if (apiKey && senderEmail) {
    return new BrevoOtpSender({ apiKey, senderEmail, senderName: env.BREVO_SENDER_NAME });
  }

  return new ConsoleOtpSender();
}
