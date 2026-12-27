import { Listener, MeghEventListener } from "@meghjs/core";
import { UserCreated } from "../events/user-created.event";

@Listener(UserCreated)
export class WelcomeListener extends MeghEventListener<UserCreated> {
  async handle(event: UserCreated) {}

  retry(event: UserCreated) {
    return this.handle(event);
  }
}

export class NotAListener {
  handler() {}
}
