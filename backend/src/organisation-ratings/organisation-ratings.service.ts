import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { ContractorsService } from '../contractors/contractors.service.js';
import type { CreateRatingDto } from './dto/create-rating.dto.js';
import type { UpdateRatingDto } from './dto/update-rating.dto.js';

const INCLUDE = {
  appointment: { include: { project: { select: { id: true, name: true, projectCode: true } } } },
  recordedBy: { select: { id: true, fullName: true } },
} as const;

@Injectable()
export class OrganisationRatingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly contractorsService: ContractorsService,
  ) {}

  private async assertAppointmentBelongs(contractorId: string, appointmentId: string) {
    const appointment = await this.prisma.organisationProjectAppointment.findFirst({ where: { id: appointmentId, contractorId } });
    if (!appointment) throw new BadRequestException('Appointment not found for this contractor');
  }

  async findAll(contractorId: string) {
    await this.contractorsService.assertExists(contractorId);
    return this.prisma.organisationRating.findMany({ where: { contractorId }, include: INCLUDE, orderBy: { createdAt: 'desc' } });
  }

  async create(contractorId: string, recordedById: string, dto: CreateRatingDto) {
    await this.contractorsService.assertExists(contractorId);
    await this.assertAppointmentBelongs(contractorId, dto.appointmentId);
    // The client rates each firm first, in its portal; Setjeka then adds its
    // own rating on top (29 Nov 2026 review, item 21). Where the project has
    // no client login, Setjeka records both, as before.
    const appointment = await this.prisma.organisationProjectAppointment.findUniqueOrThrow({ where: { id: dto.appointmentId }, select: { projectId: true } });
    const clientLogins = await this.prisma.projectMember.count({ where: { projectId: appointment.projectId, role: 'CLIENT', user: { accountType: 'EXTERNAL', status: 'ACTIVE' } } });
    if (clientLogins) {
      if (dto.raterType === 'CLIENT') throw new BadRequestException('The client rates the firm in its portal at the end of the project');
      const byClient = await this.prisma.organisationRating.count({ where: { appointmentId: dto.appointmentId, raterType: 'CLIENT' } });
      if (!byClient) throw new BadRequestException("The client rates this firm first (in its portal, at the end of the project); add Setjeka's rating after");
    }

    return this.prisma.organisationRating.create({
      data: {
        contractorId,
        appointmentId: dto.appointmentId,
        raterType: dto.raterType,
        stars: dto.stars,
        comment: dto.comment,
        recordedById,
      },
      include: INCLUDE,
    });
  }

  private async findOwnedRating(contractorId: string, ratingId: string) {
    const rating = await this.prisma.organisationRating.findFirst({ where: { id: ratingId, contractorId } });
    if (!rating) throw new NotFoundException('Rating not found');
    return rating;
  }

  async update(contractorId: string, ratingId: string, dto: UpdateRatingDto) {
    const r = await this.findOwnedRating(contractorId, ratingId);
    // The client's own rating is the client's (item 21).
    if (r.raterType === 'CLIENT' && (await this.prisma.user.count({ where: { id: r.recordedById, accountType: 'EXTERNAL' } }))) throw new BadRequestException("The client's own rating can't be changed by Setjeka");
    if (dto.raterType === 'CLIENT' && r.raterType !== 'CLIENT') throw new BadRequestException("A Setjeka rating can't be turned into the client's");
    return this.prisma.organisationRating.update({
      where: { id: ratingId },
      data: { raterType: dto.raterType, stars: dto.stars, comment: dto.comment },
      include: INCLUDE,
    });
  }

  async remove(contractorId: string, ratingId: string) {
    const r = await this.findOwnedRating(contractorId, ratingId);
    if (r.raterType === 'CLIENT' && (await this.prisma.user.count({ where: { id: r.recordedById, accountType: 'EXTERNAL' } }))) throw new BadRequestException("The client's own rating can't be removed by Setjeka");
    await this.prisma.organisationRating.delete({ where: { id: ratingId } });
  }
}
