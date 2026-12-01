import type { PrismaService } from '../prisma/prisma.service.js';

/** Needed-by dates that follow the programme (29 Nov 2026 review, item 17:
 * "I think that needed by date, those dates and everything, they can link
 * back to the program"). A Stage 0 land-rights approval can be tied to one
 * of the opportunity's programme milestones, and a project's consent to a
 * programme activity; its needed-by date is then the milestone's target date
 * or the activity's start, brought up to date whenever the list is read (the
 * app has no scheduler), so moving the programme moves the date. A link to a
 * milestone or activity that no longer exists is dropped. */
export async function followMilestones(prisma: PrismaService, opportunityId: string) {
  const rows = await prisma.opportunityApproval.findMany({ where: { opportunityId, milestoneId: { not: null } }, select: { id: true, milestoneId: true, dueDate: true } });
  if (!rows.length) return;
  const ms = await prisma.developmentMilestone.findMany({ where: { id: { in: rows.map((r) => r.milestoneId!) } }, select: { id: true, targetDate: true } });
  for (const r of rows) {
    const m = ms.find((x) => x.id === r.milestoneId);
    if (!m) await prisma.opportunityApproval.update({ where: { id: r.id }, data: { milestoneId: null } });
    else if ((m.targetDate?.getTime() ?? null) !== (r.dueDate?.getTime() ?? null)) await prisma.opportunityApproval.update({ where: { id: r.id }, data: { dueDate: m.targetDate } });
  }
}

export async function followActivities(prisma: PrismaService, projectId: string) {
  const rows = await prisma.consentApproval.findMany({ where: { projectId, scheduleActivityId: { not: null } }, select: { id: true, scheduleActivityId: true, neededBy: true } });
  if (!rows.length) return;
  const acts = await prisma.scheduleActivity.findMany({ where: { projectId, id: { in: rows.map((r) => r.scheduleActivityId!) } }, select: { id: true, startDate: true } });
  for (const r of rows) {
    const a = acts.find((x) => x.id === r.scheduleActivityId);
    if (!a) await prisma.consentApproval.update({ where: { id: r.id }, data: { scheduleActivityId: null } });
    else if (a.startDate.getTime() !== (r.neededBy?.getTime() ?? null)) await prisma.consentApproval.update({ where: { id: r.id }, data: { neededBy: a.startDate } });
  }
}
