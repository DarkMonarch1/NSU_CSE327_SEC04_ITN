/**
 * Event bus ports (hexagonal architecture).
 *
 * Defines the interface for publish-subscribe messaging. Implementations
 * may be Redis pub/sub for production or an in-memory event bus for tests.
 */

export interface Event {
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export interface EventBus {
  /**
   * Publish an event to all subscribers.
   */
  publish(event: Event): Promise<void>;

  /**
   * Subscribe to events matching the type pattern.
   * Returns a function to unsubscribe.
   */
  subscribe(
    typePattern: string | RegExp,
    handler: (event: Event) => Promise<void> | void
  ): () => void;

  /**
   * Start the event bus (for adapters that need explicit startup).
   */
  start?(): Promise<void>;

  /**
   * Stop the event bus (for adapters that need explicit cleanup).
   */
  stop?(): Promise<void>;
}
