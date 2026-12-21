import {
  OtpChallenge,
  AuthChallengeRepository,
  AuthSession,
  AuthSessionRepository
} from '../ports';

export class InMemoryAuthChallengeRepository implements AuthChallengeRepository {
  private readonly challenges = new Map<string, OtpChallenge>();

  async save(challenge: OtpChallenge): Promise<void> {
    this.challenges.set(challenge.requestId, { ...challenge });
  }

  async findById(requestId: string): Promise<OtpChallenge | null> {
    const found = this.challenges.get(requestId);
    return found ? { ...found } : null;
  }
}

export class InMemoryAuthSessionRepository implements AuthSessionRepository {
  private readonly sessions = new Map<string, AuthSession>();
  private readonly customMaxCreditsByEmail = new Map<string, number | null>();

  async save(session: AuthSession): Promise<void> {
    if (session.customMaxCredits !== undefined) {
      this.customMaxCreditsByEmail.set(session.email, session.customMaxCredits);
    }
    this.sessions.set(session.token, { ...session, ...this.creditOverride(session.email) });
  }

  async findByToken(token: string): Promise<AuthSession | null> {
    const found = this.sessions.get(token);
    return found ? { ...found, ...this.creditOverride(found.email) } : null;
  }

  async listAll(): Promise<AuthSession[]> {
    return [...this.sessions.values()].map((session) => ({
      ...session,
      ...this.creditOverride(session.email)
    }));
  }

  async findByEmail(email: string): Promise<AuthSession | null> {
    const normalized = email.trim().toLowerCase();
    let latest: AuthSession | null = null;

    for (const session of this.sessions.values()) {
      if (session.email !== normalized) continue;
      if (!latest || session.issuedAt > latest.issuedAt) latest = session;
    }

    return latest ? { ...latest, ...this.creditOverride(latest.email) } : null;
  }

  private creditOverride(email: string): { customMaxCredits?: number | null } {
    return this.customMaxCreditsByEmail.has(email)
      ? { customMaxCredits: this.customMaxCreditsByEmail.get(email)! }
      : {};
  }
}
