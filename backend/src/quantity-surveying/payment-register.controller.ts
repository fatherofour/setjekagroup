import { Controller, Get, Param, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAccessGuard } from '../auth/guards/jwt-access.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { PaymentRegisterService } from './payment-register.service.js';

/** The contractor payment register (29 Nov 2026 review, item 7). The service
 * decides who sees which contracts (a contractor only its own). */
@Controller('projects/:projectId/payment-register')
@UseGuards(JwtAccessGuard)
export class PaymentRegisterController {
  constructor(private readonly register: PaymentRegisterService) {}

  @Get()
  get(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload) {
    return this.register.register(projectId, u.sub);
  }

  @Get('pdf')
  async pdf(@Param('projectId') projectId: string, @CurrentUser() u: JwtPayload, @Res() res: Response) {
    const pdf = await this.register.registerPdf(projectId, u.sub);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="Payment register.pdf"');
    res.end(Buffer.from(pdf));
  }
}
