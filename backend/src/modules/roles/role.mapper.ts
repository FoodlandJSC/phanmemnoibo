import { FUNCTION_KEYS, type FunctionKey, type PermissionLevel, type Role } from '@foodland/shared';
import type { Selectable } from 'kysely';
import type { Role as RoleRow } from '@/db/schema';

const LEVELS: PermissionLevel[] = ['none', 'view', 'full'];

export function toRole(row: Pick<Selectable<RoleRow>, 'roleCode' | 'roleName' | 'permissions' | 'canViewHr' | 'canPost'>): Role {
  const levels: Role['levels'] = {};
  const stored = (row.permissions ?? {}) as Record<string, unknown>;
  for (const key of FUNCTION_KEYS) {
    const level = stored[key];
    if (typeof level === 'string' && LEVELS.includes(level as PermissionLevel)) levels[key as FunctionKey] = level as PermissionLevel;
  }
  return { code: row.roleCode, name: row.roleName, levels, viewPersonal: Boolean(row.canViewHr), canPost: Boolean(row.canPost) };
}
