/**
 * What each role may do. Routes check permissions, never role names, so
 * changing what a role can do is a one-line edit here.
 */
export const PERMISSIONS = {
  'contacts.view': 'See contacts',
  'contacts.create': 'Add contacts',
  'contacts.update': 'Edit contacts',
  'contacts.delete': 'Delete contacts',
  'users.view': 'See users and their roles',
  'users.manage': 'Change roles and remove users',
} as const;

export type Permission = keyof typeof PERMISSIONS;

const ALL = Object.keys(PERMISSIONS) as Permission[];

export const ROLES = {
  admin: { name: 'Admin', description: 'Everything, including users and roles', permissions: ALL },
  editor: {
    name: 'Editor',
    description: 'Adds, edits and deletes contacts',
    permissions: ['contacts.view', 'contacts.create', 'contacts.update', 'contacts.delete'],
  },
  viewer: { name: 'Viewer', description: 'Reads contacts', permissions: ['contacts.view'] },
} satisfies Record<string, { name: string; description: string; permissions: Permission[] }>;

export type Role = keyof typeof ROLES;

export const ROLE_NAMES = Object.keys(ROLES) as Role[];

/** The role new sign-ups get. An admin can promote them on the Users page. */
export const DEFAULT_ROLE: Role = 'viewer';

export function permissionsOf(role: Role): Permission[] {
  return [...(ROLES[role]?.permissions ?? [])];
}

export function hasPermission(user: { role: Role } | null | undefined, ...wanted: Permission[]) {
  if (!user) return false;
  const granted = permissionsOf(user.role);
  return wanted.some((p) => granted.includes(p));
}
