import dotenv from 'dotenv';
import { ITN_FACULTY_EMAIL } from '../domain/seat-request';

/**
 * Module-level environment bootstrap.
 *
 * Importing this file before any adapter or composition root makes env-based
 * wiring deterministic across dev, CLI, tests and production builds.
 */
dotenv.config();

export const env = process.env;

export interface AppConfig {
  /**
   * Optional Google Gemini API key for the role-locked SmartAdvisor AI
   * Assistant (model `gemini-2.5-flash`). When absent,
   * `POST /api/assistant/ask` answers with its built-in deterministic
   * knowledge + live catalog fallback engine.
   */
  geminiApiKey?: string;
  /** Inbox for seat-request notification delivery; decisions remain ITN-authorized. */
  seatRequestApproverEmail: string;
}

function readOptionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : undefined;
}

/** Snapshot of optional environment-driven configuration. */
export const config: AppConfig = {
  geminiApiKey: readOptionalEnv('GEMINI_API_KEY'),
  seatRequestApproverEmail: currentSeatRequestApproverEmail()
};

/**
 * Reads the current Gemini API key at call time so tests and hot-reloaded
 * processes always observe the latest `process.env.GEMINI_API_KEY`.
 */
export function currentGeminiApiKey(): string | undefined {
  return readOptionalEnv('GEMINI_API_KEY');
}

/** Resolves the approval-notification inbox, falling back when blank or unset. */
export function currentSeatRequestApproverEmail(): string {
  return readOptionalEnv('SEAT_REQUEST_APPROVER_EMAIL') ?? ITN_FACULTY_EMAIL;
}
