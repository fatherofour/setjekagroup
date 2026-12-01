import { CallHandler, ExecutionContext, Injectable, NestInterceptor, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { from, Observable, switchMap, tap } from 'rxjs';
import { AuditLogService } from '../audit-log.service.js';
import { PERMISSION_KEY, type RequiredPermission } from '../../permissions/decorators/require-permission.decorator.js';
import type { JwtPayload } from '../../auth/jwt-payload.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EDIT_ROUTES, fieldChanges } from '../audit-edits.js';

const MUTATING_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

type Delegate = { findUnique: (a: { where: { id: string } }) => Promise<Record<string, unknown> | null> };

/** Registered once, globally (see app.module.ts) - a no-op on any route
 * without `@RequirePermission` metadata, so no controller needs touching
 * beyond adding that decorator for permission enforcement itself. Logs
 * after a mutating request succeeds; a logging failure never fails the
 * request it's observing.
 *
 * Edits (29 Nov 2026 review, item 9): on the routes in EDIT_ROUTES the
 * record is read before and after, and the entry keeps each changed field
 * with its value before and after, so the audit log can show it and Setjeka
 * can reverse it (AuditLogService.reverse). */
@Injectable()
export class AuditLogInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditLogInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly auditLogService: AuditLogService,
    private readonly prisma: PrismaService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const required = this.reflector.get<RequiredPermission>(PERMISSION_KEY, context.getHandler());
    const request = context.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    if (!MUTATING_METHODS.has(request.method) || !request.user) return next.handle();
    const routePath = String((request.route as { path?: string } | undefined)?.path ?? '');
    const edit = request.method === 'PATCH' || request.method === 'PUT' ? EDIT_ROUTES.find((r) => r.path.test(routePath)) : undefined;
    if (!required && !edit) return next.handle();

    const recordId = edit ? String(request.params[edit.param] ?? '') : '';
    const delegate = edit ? (this.prisma as unknown as Record<string, Delegate>)[edit.delegate] : undefined;
    const read = () => (delegate && recordId ? delegate.findUnique({ where: { id: recordId } }).catch(() => null) : Promise.resolve(null));

    return from(read()).pipe(
      switchMap((before) =>
        next.handle().pipe(
          tap((body: unknown) => {
            const entityId = request.params.id
              ? String(request.params.id)
              : recordId || (body && typeof body === 'object' && 'id' in body ? String((body as { id: unknown }).id) : null);
            const projectId = request.params.projectId ? String(request.params.projectId) : edit?.delegate === 'project' ? recordId : null;
            void read()
              .then((after) => {
                const changes = edit ? fieldChanges(before, after) : [];
                return this.auditLogService.log({
                  userId: request.user!.sub,
                  action: required?.action ?? 'EDIT',
                  module: required?.module ?? edit!.module,
                  entityType: edit?.entityType,
                  entityId,
                  projectId,
                  metadata: edit ? { kind: 'FIELD_EDIT', delegate: edit.delegate, recordId, changes: changes as never } : undefined,
                });
              })
              .catch((err) => this.logger.warn(`Failed to write audit log entry: ${err}`));
          }),
        ),
      ),
    );
  }
}
