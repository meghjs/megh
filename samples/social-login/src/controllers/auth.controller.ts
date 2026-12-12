import {
  Controller,
  Get,
  MeghSession,
  Param,
  Post,
  Results,
  Session,
} from "@meghjs/core";
import { OAuthError, OAuthManager } from "@meghjs/oauth";
import { UsersService } from "../services/users.service";

@Controller("/")
export class AuthController {
  constructor(
    private readonly oauth: OAuthManager,
    private readonly users: UsersService,
  ) {}

  @Get("/login")
  login() {
    return Results.View("login", { providers: this.oauth.providers() });
  }

  /** Off to the provider. The page the visitor wanted rides along as returnTo. */
  @Get("/auth/:provider")
  signIn(@Param("provider") provider: string, @Session() session: MeghSession) {
    return this.oauth.redirect(provider, { returnTo: session.intended("/") });
  }

  /** The provider sends the browser back here with a code. */
  @Get("/auth/:provider/callback")
  async callback(@Param("provider") provider: string, @Session() session: MeghSession) {
    try {
      const { profile, returnTo } = await this.oauth.callback(provider);
      const user = this.users.findOrCreate(profile);
      // A new session ID on sign-in, so a session planted before can't ride along.
      session.regenerate().set("userId", user.id);
      session.flash("success", `Signed in as ${user.name}.`);
      return Results.Redirect(returnTo ?? "/");
    } catch (error) {
      // Denied, expired, or started in another browser: back to the login page.
      if (!(error instanceof OAuthError)) throw error;
      session.flash("error", error.message);
      return Results.Redirect("/login");
    }
  }

  @Post("/logout")
  logout(@Session() session: MeghSession) {
    session.destroy();
    return Results.Redirect("/login", 303);
  }
}
