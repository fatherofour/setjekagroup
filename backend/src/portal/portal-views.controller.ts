import { Body, Controller, Get, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import type { Request, Response } from 'express';
import { InvestmentDecisionsService } from '../opportunities/investment-decisions.service.js';
import { SignoffService } from '../signoff/signoff.service.js';
import { requestMeta } from '../signoff/signoff.controller.js';
import { DecisionDto } from '../signoff/dto/decision.dto.js';
import { PortalViewsService } from './portal-views.service.js';
import { ClientProjectsService } from './client-projects.service.js';
import { VendorQuoteDto } from './dto/vendor-quote.dto.js';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';

@Controller('client-portal')
@UseGuards(JwtAccessGuard)
export class ClientPortalController {
  constructor(
    private readonly views: PortalViewsService,
    private readonly projects: ClientProjectsService,
    private readonly decisions: InvestmentDecisionsService,
    private readonly signoff: SignoffService,
  ) {}

  /** The client's investment decision on a development (28 Nov 2026):
   * Approved, Approved with comments, Rejected or Rejected with comments,
   * signed. */
  @Post('opportunities/:id/decision')
  async decide(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Body() dto: DecisionDto, @Req() req: Request) {
    await this.decisions.clientDecide(id, user.sub, dto, requestMeta(req));
    return this.views.clientOpportunity(user.sub, id);
  }

  /** A signed document filed on the client's own development. */
  @Get('opportunities/:id/documents/:docId/file')
  async signedDocument(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Param('docId') docId: string, @Res() res: Response) {
    const f = await this.views.clientSignedDocument(user.sub, id, docId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.filename)}"`);
    createReadStream(f.path).pipe(res);
  }

  @Get('opportunities/:id/signed/:recordId')
  async signedDecision(@CurrentUser() user: JwtPayload, @Param('id') id: string, @Param('recordId') recordId: string, @Res() res: Response) {
    const f = await this.signoff.opportunitySignedFile(id, user.sub, recordId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(f.filename)}"`);
    createReadStream(f.path).pipe(res);
  }

  @Get('projects')
  myProjects(@CurrentUser() user: JwtPayload) {
    return this.projects.projects(user.sub);
  }

  @Get('projects/:id')
  project(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.projects.project(user.sub, id);
  }

  @Get('opportunities')
  opportunities(@CurrentUser() user: JwtPayload) {
    return this.views.clientOpportunities(user.sub);
  }

  @Get('opportunities/:id')
  opportunity(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.views.clientOpportunity(user.sub, id);
  }

  @Post('opportunities/:id/confirm-vision')
  confirmVision(@CurrentUser() user: JwtPayload, @Param('id') id: string) {
    return this.views.confirmVision(user.sub, id);
  }
}

@Controller('vendor-portal')
@UseGuards(JwtAccessGuard)
export class VendorPortalController {
  constructor(private readonly views: PortalViewsService) {}

  @Get('rfqs')
  rfqs(@CurrentUser() user: JwtPayload) {
    return this.views.vendorRfqs(user.sub);
  }

  @Post('rfqs/:rfqId/quote')
  submitQuote(@CurrentUser() user: JwtPayload, @Param('rfqId') rfqId: string, @Body() dto: VendorQuoteDto) {
    return this.views.submitQuote(user.sub, rfqId, dto);
  }

  @Post('rfqs/:rfqId/quote/withdraw')
  withdrawQuote(@CurrentUser() user: JwtPayload, @Param('rfqId') rfqId: string) {
    return this.views.withdrawQuote(user.sub, rfqId);
  }
}
