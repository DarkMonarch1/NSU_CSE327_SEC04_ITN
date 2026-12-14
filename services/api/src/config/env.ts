import dotenv from 'dotenv';

/**
 * Module-level environment bootstrap.
 *
 * Importing this file before any adapter or composition root makes env-based
 * wiring deterministic across dev, CLI, tests and production builds.
 */
dotenv.config();

export const env = process.env;
