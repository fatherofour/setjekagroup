import { Controller, Get, Param, ParseUUIDPipe, Res, UseGuards } from '@nestjs/common';
import { createReadStream, existsSync } from 'node:fs';
import type { Response } from 'express';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { OperatorPortalService } from './operator-portal.service.js';

/** The hotel operator's portal (29 Nov 2026): read-only. */
@Controller('operator-portal')
@UseGuards(JwtAccessGuard)
export class OperatorPortalController {
  constructor(private readonly operator: OperatorPortalService) {}

  @Get('projects')
  projects(@CurrentUser() user: JwtPayload) {
    return this.operator.projects(user.sub);
  }

  @Get('projects/:id')
  project(@CurrentUser() user: JwtPayload, @Param('id', ParseUUIDPipe) id: string) {
    return this.operator.project(user.sub, id);
  }

  @Get('projects/:id/drawings/:documentId/file')
  async drawing(@CurrentUser() user: JwtPayload, @Param('id', ParseUUIDPipe) id: string, @Param('documentId', ParseUUIDPipe) documentId: string, @Res() res: Response) {
    const f = await this.operator.drawingFile(user.sub, id, documentId);
    if (!existsSync(f.path)) {
      res.status(404).json({ message: 'The file is missing on the server' });
      return;
    }
    res.setHeader('Content-Type', f.mimeType || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.filename)}"`);
    createReadStream(f.path).pipe(res);
  }
}
