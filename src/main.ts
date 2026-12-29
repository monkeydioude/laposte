import * as grpc from "@grpc/grpc-js";
import { getPool } from "./db";
import { makeMailer } from "./email";
import { processEmailTask } from "./emailService";
import { env, requireForSending } from "./env";
import { BrokerClient, Message } from "./grpc/heyo_client";
import { createHttpServer } from "./http";
import { makePendingTasks, makeShutdown } from "./shutdown";
import { subscribeTo } from "./subscription";
import { supportedEvents } from "./utils";


const DRAIN_TIMEOUT_MS = 10_000;

const broker = new BrokerClient(env.BROKER_ADDR, grpc.credentials.createInsecure());
const missing = requireForSending();
const mailer = !env.DRY_RUN
  ? makeMailer({
      host: env.SMTP_HOST!,
      port: env.SMTP_PORT,
      user: env.SMTP_USER!,
      pass: env.SMTP_PASS!,
      from: env.SMTP_FROM!,
    })
  : null;

const tasks = makePendingTasks();
const shutdown = makeShutdown(() => tasks.drain(DRAIN_TIMEOUT_MS), (code) => process.exit(code));

function handleMessage(eventName: string, msg: Message) {
  console.log(
    `Message (${msg.clientName || msg.clientId || "unknown"}) > @${msg.event} ${msg.data}`
  );
  tasks.track(processEmailTask(eventName, msg, mailer).catch((err) => {
    console.error(`[processEmailTask fatal error] ${eventName}:`, err);
  }));
}

async function main() {
  await getPool();
  if (!env.DRY_RUN && missing.length) {
    throw new Error("Missing SMTP env: " + missing.join(", "));
  }

  const app = createHttpServer();
  await app.listen({ port: env.HTTP_PORT, host: "0.0.0.0" });
  console.log(`[email] DRY_RUN: ${env.DRY_RUN}${
    !env.DRY_RUN ? "\n!! EMAILS WILL BE SENT !!\n!! EMAILS WILL BE SENT !!\n!! EMAILS WILL BE SENT !!" : ""
  }`);
  console.log(`[http] listening on: ${env.HTTP_PORT}`);

  for (const evt of supportedEvents()) {
    try {
      subscribeTo(evt, { broker, serviceName: env.SERVICE_NAME, onMessage: handleMessage, onClosed: shutdown });
      console.log(`[subscribe] listening for '${evt}' events`);
    } catch (e: unknown) {
      console.error(
        `[subscribe error] ${evt}:`,
        e instanceof Error ? e.message : String(e),
      );
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
