import type { Role, User } from '../shared/types.ts';
import { HttpError } from './http-error.ts';

export function assertRole(user: User, role: Role): void {
  if (user.role !== role) throw new HttpError(403, `Only a ${role} can do this.`);
}
