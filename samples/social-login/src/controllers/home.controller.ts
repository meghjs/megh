import { AuthUser, Authorized, Controller, Get, Results } from "@meghjs/core";
import type { User } from "../services/users.service";

@Controller("/")
export class HomeController {
  /** Only for signed-in users: everyone else is sent to /login, and back here after. */
  @Authorized()
  @Get("/")
  home(@AuthUser() user: User) {
    return Results.View("home", { user });
  }
}
