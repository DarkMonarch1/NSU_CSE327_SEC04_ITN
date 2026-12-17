/**
 * In-memory event bus adapter for testing.
 *
 * Uses a simple in-memory map of subscribers. Events are delivered
 * synchronously to all matching subscribers.
 */

import { Event, EventBus } from '../ports/event-bus';

export class InMemoryEventBus implements EventBus {
  private subscribers: { pattern: string | RegExp; handler: (event: Event) => Promise<void> | void }[] =
    [];
  private started = false;

  async start(): Promise<void> {
    this.started = true;
  }

  async stop(): Promise<void> {
    this.started = false;
    this.subscribers = [];
  }

  publish(event: Event): Promise<void> {
    if (!this.started) {
      return Promise.resolve();
    }
    for (const { pattern, handler } of this.subscribers) {
      if (typeof pattern === 'string' ? event.type === pattern : pattern.test(event.type)) {
        // Fire-and-forget to avoid blocking on slow handlers
        void handler(event);
      }
    }
    return Promise.resolve();
  }

  subscribe(
    typePattern: string | RegExp,
    handler: (event: Event) => Promise<void> | void
  ): () => void {
    this.subscribers.push({ pattern: typePattern, handler });
    return () => {
      this.subscribers = this.subscribers.filter(
        (sub) => sub.pattern !== typePattern || sub.handler !== handler
      );
    };
  }
}
