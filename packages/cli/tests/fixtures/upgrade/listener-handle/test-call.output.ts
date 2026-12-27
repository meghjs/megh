import { WelcomeListener } from "../src/listeners/welcome.listener";

const listener = new WelcomeListener();
// TODO(megh-upgrade): If this calls a listener, its method is now handle(). See https://meghjs.github.io/getting-started/upgrading-0.11#listeners-use-handle
await listener.handler({} as never);
