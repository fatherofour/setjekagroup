import type { ProjectMemberRole } from '../generated/prisma/enums.js';
import type { PrismaService } from '../prisma/prisma.service.js';

/** Who a tick was made for, when the person ticking doesn't hold the role
 * (29 Nov 2026 review, item 10: the project manager "should still have
 * access to the quantity surveyor's portal ... we can tick off some of these
 * on their behalf ... as long as there's a back end system that records who
 * actually ticked it"). Returns null when they tick their own item, or one of
 * Setjeka's own lead roles (the DM and the PM are Setjeka). */
export async function onBehalfOf(prisma: PrismaService, projectId: string, userId: string, roleLabel: string, memberRoles: ProjectMemberRole[], leads: string[], roleKey: string) {
  if (leads.includes(roleKey)) return null;
  const holders = await prisma.projectMember.findMany({
    where: { projectId, role: { in: memberRoles } },
    select: { userId: true, externalName: true, user: { select: { fullName: true } } },
  });
  if (holders.some((h) => h.userId === userId)) return null;
  const names = holders.map((h) => h.user?.fullName ?? h.externalName).filter(Boolean);
  return names.length ? `${names.join(', ')} (${roleLabel})` : `the ${roleLabel}`;
}
