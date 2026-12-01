import { CallHandler, ExecutionContext, ForbiddenException, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import type { Observable } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service.js';
import type { JwtPayload } from '../auth/jwt-payload.js';

// What an operator-only login may call: signing in and out, its own
// account, its notifications, and the operator portal.
const OPERATOR_ALLOWED = [/^\/api\/auth\//, /^\/api\/operator-portal(\/|$)/, /^\/api\/notifications(\/|$)/];
const PROJECT_PATH = /^\/api\/projects\/([0-9a-f-]{36})(\/|$)/i;

/** Keeps the hotel operator in its portal (29 Nov 2026). The operator role
 * has no permissions on the role matrix, but some project screens check
 * only that the caller is on the team, so this closes the rest of the API
 * outright rather than trusting every screen to remember the operator:
 * - a login whose only part on any project is OPERATOR (and that is no
 *   client or firm login) may call only OPERATOR_ALLOWED;
 * - any outside login whose only part on a given project is OPERATOR can't
 *   open that project's own screens (/api/projects/:id/...).
 * Internal staff and admins are never affected. Runs after the route's
 * guards, so request.user is set on signed-in routes. */
@Injectable()
export class OperatorFenceInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    const user = req.user;
    if (!user || user.role === 'ADMIN' || user.accountType === 'INTERNAL') return next.handle();
    const path = (req.originalUrl ?? req.url).split('?')[0];

    const roles = await this.prisma.projectMember.findMany({ where: { userId: user.sub }, select: { role: true, projectId: true } });
    if (!roles.some((r) => r.role === 'OPERATOR')) return next.handle();

    const account = await this.prisma.user.findUnique({ where: { id: user.sub }, select: { clientId: true, contractorId: true } });
    const operatorOnly = roles.every((r) => r.role === 'OPERATOR') && !account?.clientId && !account?.contractorId;
    if (operatorOnly && !OPERATOR_ALLOWED.some((re) => re.test(path))) throw new ForbiddenException('The operator portal is the only part of the platform open to this account');

    const m = PROJECT_PATH.exec(path);
    if (m) {
      const here = roles.filter((r) => r.projectId === m[1]);
      if (here.length && here.every((r) => r.role === 'OPERATOR')) throw new ForbiddenException('The operator portal is the only part of this project open to this account');
    }
    return next.handle();
  }
}
