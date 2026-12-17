import { createClient } from 'redis';
import { EventBus } from '../ports/event-bus';

export interface RedisEventBusOptions {
  redisUrl: string;
}

export class RedisEventBus implements EventBus {
  private client: any;
  private subscriber: any;
  private subscriptions = new Map<string, ((event: any) => void)[]>();

  constructor(options: RedisEventBusOptions) {
    this.client = createClient({ url: options.redisUrl });
    this.subscriber = createClient({ url: options.redisUrl });
    this.client.on('error', (err: unknown) => {
      console.warn('[RedisEventBus] publisher error:', (err as Error).message);
    });
    this.subscriber.on('error', (err: unknown) => {
      console.warn('[RedisEventBus] subscriber error:', (err as Error).message);
    });
  }

  async start(): Promise<void> {
    await this.client.connect();
    await this.subscriber.connect();

    this.subscriber.on('message', (channel: string, message: string) => {
      const callbacks = this.subscriptions.get(channel);
      if (callbacks) {
        const event = JSON.parse(message);
        callbacks.forEach((cb) => cb(event));
      }
    });
  }

  async stop(): Promise<void> {
    await this.subscriber.disconnect();
    await this.client.disconnect();
  }

  async publish(event: { type: string; payload: any; timestamp: string }): Promise<void> {
    const channel = event.type;
    const message = JSON.stringify(event);
    await this.client.publish(channel, message);
  }

  subscribe(pattern: string | RegExp, callback: (event: any) => void): () => void {
    const channel = typeof pattern === 'string' ? pattern : pattern.source.replace(/^\^|\$$/g, '');
    if (!this.subscriptions.has(channel)) {
      this.subscriptions.set(channel, []);
      void this.subscriber.subscribe(channel);
    }

    const callbacks = this.subscriptions.get(channel)!;
    callbacks.push(callback);

    return () => {
      const idx = callbacks.indexOf(callback);
      if (idx > -1) {
        callbacks.splice(idx, 1);
      }
      if (callbacks.length === 0) {
        this.subscriptions.delete(channel);
        void this.subscriber.unsubscribe(channel);
      }
    };
  }
}
