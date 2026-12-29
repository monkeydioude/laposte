import { EventEmitter } from "events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Subscriber } from "../src/grpc/heyo_client";
import { subscribeTo } from "../src/subscription";


function subscribeToFake(eventName: string) {
  const stream = new EventEmitter();
  const subscription = vi.fn((_: Subscriber) => stream);
  const onMessage = vi.fn();
  const onClosed = vi.fn();
  subscribeTo(eventName, { broker: { subscription }, serviceName: "email-service", onMessage, onClosed });
  return { stream, subscription, onMessage, onClosed };
}

describe("subscribeTo", () => {
  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("subscribes under the service's name and passes on its event's messages only", () => {
    const { stream, subscription, onMessage, onClosed } = subscribeToFake("new.user");
    const msg = { event: "new.user", data: "{}" };

    stream.emit("data", msg);
    stream.emit("data", { event: "delete.user", data: "{}" });

    expect(subscription.mock.calls[0]![0]).toMatchObject({ event: "new.user", name: "email-service" });
    expect(onMessage.mock.calls).toEqual([["new.user", msg]]);
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("reports a stream closed cleanly by the broker", () => {
    const { stream, onClosed } = subscribeToFake("new.user");
    stream.emit("end");
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("reports a stream error", () => {
    const { stream, onClosed } = subscribeToFake("new.user");
    stream.emit("error", new Error("UNAVAILABLE"));
    expect(onClosed).toHaveBeenCalledTimes(1);
  });
});
