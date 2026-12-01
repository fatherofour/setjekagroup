import type { AuthUser } from './auth-context';

/** A client login: an external account tied to a client organisation. */
export function isClientUser(user: Pick<AuthUser, 'accountType' | 'role' | 'clientId'> | null | undefined) {
  return Boolean(user && user.accountType !== 'INTERNAL' && user.role !== 'ADMIN' && user.clientId);
}

/** A hotel operator's login (29 Nov 2026): an outside account on a
 * project as the OPERATOR, with no client or firm portal. The API keeps it
 * to the operator portal; the screens send it there. */
export function isOperatorUser(user: Pick<AuthUser, 'accountType' | 'role' | 'clientId' | 'contractorId' | 'operator'> | null | undefined) {
  return Boolean(user && user.operator && user.accountType !== 'INTERNAL' && user.role !== 'ADMIN' && !user.clientId && !user.contractorId);
}

/** Where a login starts. */
export function homeFor(user: AuthUser | null | undefined) {
  if (!user) return '/login';
  if (isOperatorUser(user)) return '/operator';
  if (isClientUser(user)) return '/portal';
  return '/dashboard';
}

/** Clients work in their portal rather than the full project workspace, so
 * a link into a project's tabs opens the client's portal page for it. */
export function clientLink(link: string, user: Pick<AuthUser, 'accountType' | 'role' | 'clientId'> | null | undefined) {
  if (!isClientUser(user)) return link;
  const m = link.match(/^\/projects\/([0-9a-f-]{36})/);
  if (!m) return link;
  // Land on the matching part of the portal page where there is one.
  const tab = new URLSearchParams(link.split('?')[1] ?? '').get('tab');
  const anchor = tab === 'photos' ? '#photos' : tab === 'documents' ? '#documents' : tab === 'meetings' ? '#meetings' : tab === 'commercial' ? '#approvals' : '';
  return `/portal/projects/${m[1]}${anchor}`;
}
