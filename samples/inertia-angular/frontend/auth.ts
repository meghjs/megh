import { computed } from '@angular/core';
import { usePage } from './inertia';

export type Role = 'admin' | 'editor' | 'viewer';
export type AuthUser = { id: number; name: string; email: string; role: Role; createdAt: string };

/** The props every page gets from app.shareInertia() in src/app.ts. */
export type SharedProps = {
  appName: string;
  auth: { user: AuthUser | null; permissions: string[] };
  flash: { success: string | null; error: string | null; status: string | null; resetLink: string | null };
};

/**
 * The logged-in user and their permissions. `can()` only hides what the user
 * can't use: the server checks every request again with @Authorized.
 */
export function useAuth() {
  const page = usePage<SharedProps>();
  const user = computed(() => page().props.auth?.user ?? null);
  const permissions = computed(() => page().props.auth?.permissions ?? []);
  return {
    user,
    permissions,
    can: (permission: string) => permissions().includes(permission),
  };
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export const ROLE_LABELS: Record<Role, string> = { admin: 'Admin', editor: 'Editor', viewer: 'Viewer' };
