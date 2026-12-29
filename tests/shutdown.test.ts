import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makePendingTasks, makeShutdown } from "../src/shutdown";


function deferred() {
  let resolve!: () => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function shutdownWaitingFor(task: Promise<void>, timeoutMs: number) {
  const tasks = makePendingTasks();
  const exit = vi.fn();
  tasks.track(task);
  return { exit, shutdown: makeShutdown(() => tasks.drain(timeoutMs), exit) };
}

describe("shutdown", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("exits with an error code at once when nothing is pending", async () => {
    const exit = vi.fn();
    await makeShutdown(() => makePendingTasks().drain(1000), exit)();
    expect(exit.mock.calls).toEqual([[1]]);
  });

  it("waits for the pending tasks before exiting", async () => {
    const sending = deferred();
    const { exit, shutdown } = shutdownWaitingFor(sending.promise, 1000);

    const stopped = shutdown();
    await vi.advanceTimersByTimeAsync(500);
    expect(exit).not.toHaveBeenCalled();

    sending.resolve();
    await stopped;
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("exits when a pending task fails", async () => {
    const sending = deferred();
    const { exit, shutdown } = shutdownWaitingFor(sending.promise, 1000);

    const stopped = shutdown();
    sending.reject(new Error("SMTP down"));
    await stopped;
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("stops waiting for a stuck task after the timeout", async () => {
    const { exit, shutdown } = shutdownWaitingFor(deferred().promise, 1000);

    const stopped = shutdown();
    await vi.advanceTimersByTimeAsync(1000);
    await stopped;
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it("exits once when every stream closes", async () => {
    const exit = vi.fn();
    const shutdown = makeShutdown(async () => {}, exit);
    await Promise.all([shutdown(), shutdown(), shutdown()]);
    expect(exit).toHaveBeenCalledTimes(1);
  });
});
