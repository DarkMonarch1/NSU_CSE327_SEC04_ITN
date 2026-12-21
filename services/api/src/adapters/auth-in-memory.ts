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

  async save(session: AuthSession): Promise<void> {
    this.sessions.set(session.token, { ...session });
  }

  async findByToken(token: string): Promise<AuthSession | null> {
    const found = this.sessions.get(token);
    return found ? { ...found } : null;
  }

  async listAll(): Promise<AuthSession[]> {
    return [...this.sessions.values()].map((session) => ({ ...session }));
  }

  async findByEmail(email: string): Promise<AuthSession | null> {
    const normalized = email.trim().toLowerCase();
    let latest: AuthSession | null = null;

    for (const session of this.sessions.values()) {
      if (session.email !== normalized) continue;
      if (!latest || session.issuedAt > latest.issuedAt) latest = session;
    }

    return latest ? { ...latest } : null;
  }
}
