import { AppService, MeghAuthentication, currentSession, type HttpRequest } from "@meghjs/core";
import { UsersService, type User } from "../services/users.service";

/** `request.user` is the user whose id the session holds. */
@AppService
export class SessionAuthentication extends MeghAuthentication<User> {
  constructor(private readonly users: UsersService) {
    super();
  }

  async authenticate(_request: HttpRequest): Promise<User | null> {
    const id = currentSession()?.get<number>("userId");
    return (id && this.users.find(id)) || null;
  }
}
