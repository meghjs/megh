import {
  AuthUser,
  Authorized,
  Controller,
  Get,
  MeghSession,
  Param,
  Post,
  Results,
  Session,
} from "@meghjs/core";
import { OAuthException, OAuthManager } from "@meghjs/oauth";
import { providerName } from "../providers";
import { UsersService, type User } from "../services/users.service";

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

  /**
   * Link another provider to the signed-in user (the buttons on the home
   * page). A POST, so another site can't start it with a plain link; the
   * session remembers who asked, for the callback.
   */
  @Authorized()
  @Post("/auth/:provider/link")
  link(@Param("provider") provider: string, @AuthUser() user: User, @Session() session: MeghSession) {
    session.set("linkUserId", user.id);
    return this.oauth.redirect(provider, { returnTo: "/" });
  }

  /** The provider sends the browser back here with a code. */
  @Get("/auth/:provider/callback")
  async callback(@Param("provider") provider: string, @Session() session: MeghSession) {
    // Set by link() above; used once. Only counts for the same signed-in user.
    const linkUserId = session.pull<number>("linkUserId");
    const linkTo = linkUserId === session.get<number>("userId") ? this.users.find(linkUserId!) : undefined;
    if (linkTo) return this.linkCallback(provider, linkTo, session);
    try {
      const { profile, returnTo } = await this.oauth.callback(provider);
      const user = this.users.findOrCreate(profile);
      // A new session ID on sign-in, so a session planted before can't ride along.
      session.regenerate().set("userId", user.id);
      session.flash("success", `Signed in as ${user.name}.`);
      return Results.Redirect(returnTo ?? "/");
    } catch (error) {
      // Denied, expired, or started in another browser: back to the login page.
      if (!(error instanceof OAuthException)) throw error;
      session.flash("error", error.message);
      return Results.Redirect("/login");
    }
  }

  private async linkCallback(provider: string, user: User, session: MeghSession) {
    try {
      const { profile } = await this.oauth.callback(provider);
      const error = this.users.link(user, profile);
      if (error) session.flash("error", error);
      else session.flash("success", `Linked your ${providerName(provider)} account.`);
    } catch (error) {
      if (!(error instanceof OAuthException)) throw error;
      session.flash("error", error.message);
    }
    return Results.Redirect("/");
  }

  @Post("/logout")
  logout(@Session() session: MeghSession) {
    session.destroy();
    return Results.Redirect("/login", 303);
  }
}
