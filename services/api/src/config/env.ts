import dotenv from 'dotenv';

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
   * Optional Groq API key for the domain-locked SmartAdvisor AI Assistant.
   * When absent, `POST /api/assistant/ask` answers with its built-in
   * deterministic knowledge + live catalog fallback engine.
   */
  groqApiKey?: string;
}

function readOptionalEnv(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : undefined;
}

/** Snapshot of optional environment-driven configuration. */
export const config: AppConfig = {
  groqApiKey: readOptionalEnv('GROQ_API_KEY')
};

/**
 * Reads the current Groq API key at call time so tests and hot-reloaded
 * processes always observe the latest `process.env.GROQ_API_KEY`.
 */
export function currentGroqApiKey(): string | undefined {
  return readOptionalEnv('GROQ_API_KEY');
}
