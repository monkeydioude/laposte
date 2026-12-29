import { v4 } from "uuid";

import type { Message, Subscriber } from "./grpc/heyo_client";


export interface EventBroker {
  subscription(subscriber: Subscriber): Pick<NodeJS.EventEmitter, "on">;
}

export interface SubscriptionDeps {
  broker: EventBroker;
  serviceName: string;
  onMessage: (eventName: string, msg: Message) => void;
  onClosed: () => void;
}

export function subscribeTo(eventName: string, deps: SubscriptionDeps): void {
  const stream = deps.broker.subscription({ event: eventName, clientId: v4(), name: deps.serviceName });

  stream.on("data", (msg: Message) => {
    if (msg.event === eventName) {
      deps.onMessage(eventName, msg);
    }
  });
  stream.on("end", () => {
    console.warn(`[stream end] server closed the stream for ${eventName}`);
    deps.onClosed();
  });
  stream.on("error", (err: unknown) => {
    console.error(`Stream error for ${eventName}:`, err);
    deps.onClosed();
  });
}
