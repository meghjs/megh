import path from "path";
import { Megh } from "@meghjs/core";
import { github } from "@meghjs/oauth";
import { AppAuthorization } from "./auth/authorization";
import { SessionAuthentication } from "./auth/session.authentication";
import { AuthController } from "./controllers/auth.controller";
import { HomeController } from "./controllers/home.controller";

const app = Megh.createApplication();

// Who is signed in lives in the session (SESSION_SECRET). Pages that need a
// signed-in user send browsers to /login.
app.useSession({ loginPath: "/login", maxAge: "8h" });
app.useAuthentication(SessionAuthentication);
app.useAuthorization(AppAuthorization);

// Sign in with GitHub. GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET come from
// .env; callback URLs are APP_URL + /auth/github/callback. The state cookie
// is sealed with SESSION_SECRET (or OAUTH_SECRET, when set).
app.useOAuth({
  providers: {
    github: github({ enterpriseUrl: process.env.GITHUB_ENTERPRISE_URL || undefined }),
  },
});

// views/**/*.megh.html, styled with the Megh UI kit in public/css.
app.useViews({ root: path.join(process.cwd(), "views") });
app.useStaticFiles({ root: path.join(process.cwd(), "public"), prefix: "/static/" });

app.useControllers([HomeController, AuthController]);

export default app;
