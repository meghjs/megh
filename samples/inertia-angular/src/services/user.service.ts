import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { AppService, Hash } from '@meghjs/core';
import { DEFAULT_ROLE, type Role } from '../auth/permissions';

export type User = {
  id: number;
  name: string;
  email: string;
  role: Role;
  password: string;
  createdAt: string;
};

/** A user without the password hash: what pages and logs get. */
export type PublicUser = Omit<User, 'password'>;

export function toPublic({ password: _password, ...user }: User): PublicUser {
  return user;
}

const RESET_TTL_MS = 60 * 60 * 1000;
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

/** The demo accounts, all with the password `password`. */
export const DEMO_USERS: { name: string; email: string; role: Role }[] = [
  { name: 'Ada Admin', email: 'admin@example.com', role: 'admin' },
  { name: 'Eddie Editor', email: 'editor@example.com', role: 'editor' },
  { name: 'Vera Viewer', email: 'viewer@example.com', role: 'viewer' },
];

/**
 * In-memory users, so the sample needs no database. Passwords are hashed
 * with Megh's Hash (scrypt by default); reset tokens are kept only as hashes.
 */
@AppService
export class UserService {
  private nextId = 1;
  private readonly users: User[] = [];
  private readonly resets = new Map<string, { tokenHash: string; expires: number }>();
  /** Hashing is async, so the demo users are added once, before the first lookup. */
  private readonly ready = this.seed();
  /** Compared against when the email is unknown, so a miss takes as long as a wrong password. */
  private dummyHash = '';

  private async seed() {
    const password = await Hash.make('password');
    this.dummyHash = password;
    for (const demo of DEMO_USERS) this.users.push(this.build({ ...demo, password }));
  }

  private build(input: { name: string; email: string; role: Role; password: string }): User {
    return { id: this.nextId++, ...input, email: input.email.toLowerCase(), createdAt: new Date().toISOString() };
  }

  async all(): Promise<User[]> {
    await this.ready;
    return [...this.users];
  }

  async find(id: number): Promise<User | undefined> {
    await this.ready;
    return this.users.find((u) => u.id === id);
  }

  async findByEmail(email: string): Promise<User | undefined> {
    await this.ready;
    return this.users.find((u) => u.email === email.toLowerCase());
  }

  /** The user with this email and password, or null. */
  async attempt(email: string, password: string): Promise<User | null> {
    const user = await this.findByEmail(email);
    const ok = await Hash.check(password, user?.password ?? this.dummyHash);
    return user && ok ? user : null;
  }

  async checkPassword(user: User, password: string) {
    return Hash.check(password, user.password);
  }

  async create(input: { name: string; email: string; password: string; role?: Role }): Promise<User> {
    await this.ready;
    const user = this.build({
      name: input.name,
      email: input.email,
      role: input.role ?? DEFAULT_ROLE,
      password: await Hash.make(input.password),
    });
    this.users.push(user);
    return user;
  }

  async updateProfile(id: number, input: { name: string; email: string }) {
    const user = await this.find(id);
    if (user) Object.assign(user, { name: input.name, email: input.email.toLowerCase() });
    return user;
  }

  async updatePassword(id: number, password: string) {
    const user = await this.find(id);
    if (user) user.password = await Hash.make(password);
  }

  async setRole(id: number, role: Role) {
    const user = await this.find(id);
    if (user) user.role = role;
    return user;
  }

  async remove(id: number) {
    await this.ready;
    const i = this.users.findIndex((u) => u.id === id);
    if (i >= 0) this.users.splice(i, 1);
  }

  async countRole(role: Role) {
    return (await this.all()).filter((u) => u.role === role).length;
  }

  /** A one-hour reset token for the account, or null when there is none. */
  async createResetToken(email: string): Promise<string | null> {
    const user = await this.findByEmail(email);
    if (!user) return null;
    const token = randomBytes(32).toString('hex');
    this.resets.set(user.email, { tokenHash: sha256(token), expires: Date.now() + RESET_TTL_MS });
    return token;
  }

  /** Set a new password if the token matches; the token works once. */
  async resetPassword(email: string, token: string, password: string): Promise<boolean> {
    const key = email.toLowerCase();
    const entry = this.resets.get(key);
    const user = await this.findByEmail(key);
    if (!entry || !user || entry.expires < Date.now()) return false;
    const given = Buffer.from(sha256(token), 'hex');
    const stored = Buffer.from(entry.tokenHash, 'hex');
    if (given.length !== stored.length || !timingSafeEqual(given, stored)) return false;
    this.resets.delete(key);
    user.password = await Hash.make(password);
    return true;
  }
}
