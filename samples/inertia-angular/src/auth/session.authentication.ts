import { AppService, MeghAuthentication, currentSession, type IRequest } from '@meghjs/core';
import { UserService, type User } from '../services/user.service';

/** The logged-in user is the one whose id the session holds. */
@AppService
export class SessionAuthentication extends MeghAuthentication<User> {
  constructor(private readonly users: UserService) {
    super();
  }

  async authenticate(_request: IRequest) {
    const id = currentSession()?.get<number>('userId');
    return (id && (await this.users.find(id))) || null;
  }
}
