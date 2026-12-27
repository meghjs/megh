import app from "./server";
import { EmailQueue } from "./queues/email.queue";

app.useWorkers([EmailQueue]);
