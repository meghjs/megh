import { WelcomeListener } from "../src/listeners/welcome.listener";

const listener = new WelcomeListener();
await listener.handler({} as never);
