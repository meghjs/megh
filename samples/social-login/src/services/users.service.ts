import { AppService } from "@meghjs/core";
import type { OAuthProfile } from "@meghjs/oauth";

export interface User {
  id: number;
  name: string;
  /** Only an address the provider has verified. */
  email: string | null;
  avatar: string | null;
  /** Provider accounts that sign in as this user: "github:12345". */
  accounts: string[];
}

/**
 * Users, kept in memory so the sample needs no database. The rules are the
 * ones `megh sc:auth --social` generates for a real users table:
 * 1. A provider account seen before signs in as the same user.
 * 2. Otherwise, a user with the same email is linked, but only when the
 *    provider has verified that email. Linking on an unverified one would let
 *    anyone who adds your address at the provider sign in as you.
 * 3. Otherwise, a new user.
 */
@AppService
export class UsersService {
  private users: User[] = [];
  private nextId = 1;

  find(id: number): User | undefined {
    return this.users.find((u) => u.id === id);
  }

  findOrCreate(profile: OAuthProfile): User {
    const account = `${profile.provider}:${profile.id}`;
    const linked = this.users.find((u) => u.accounts.includes(account));
    if (linked) return linked;

    const email = profile.emailVerified ? profile.email : null;
    const sameEmail = email ? this.users.find((u) => u.email === email) : undefined;
    if (sameEmail) {
      sameEmail.accounts.push(account);
      return sameEmail;
    }

    const user: User = {
      id: this.nextId++,
      name: profile.name ?? profile.username ?? email ?? "New user",
      email,
      avatar: profile.avatar,
      accounts: [account],
    };
    this.users.push(user);
    return user;
  }
}
