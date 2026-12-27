import { Listener, MeghEventListener } from "@meghjs/core";
import { UserCreated } from "../events/user-created.event";

@Listener(UserCreated)
export class WelcomeListener extends MeghEventListener<UserCreated> {
  async handler(event: UserCreated) {}

  retry(event: UserCreated) {
    return this.handler(event);
  }
}

export class NotAListener {
  handler() {}
}
