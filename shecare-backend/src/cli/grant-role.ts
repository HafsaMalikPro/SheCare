import { PrismaClient } from '@prisma/client';
import { ADMIN_ROLES, type AdminRole } from 'shecare-shared';

/**
 * Operator CLI: grant or revoke an admin role for an existing, verified account. Used to bootstrap the first
 * Super Admin (roles are otherwise managed in the admin portal). Every change is written to the audit log as a
 * system action. Admin roles never grant default access to health records (§7.1).
 *
 *   node dist.nosync/cli/grant-role.js <email> <role> [--revoke]
 */
export async function grantRole(prisma: PrismaClient, email: string, role: AdminRole, revoke = false) {
  const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true, emailVerifiedAt: true } });
  if (!user) throw new Error(`No account with email ${email}`);
  if (!user.emailVerifiedAt) throw new Error('The account must verify its email before it can hold an admin role');
  await prisma.$transaction(async (tx) => {
    if (revoke) await tx.userRoleAssignment.deleteMany({ where: { userId: user.id, role } });
    else await tx.userRoleAssignment.upsert({ where: { userId_role: { userId: user.id, role } }, create: { userId: user.id, role }, update: {} });
    await tx.auditLog.create({
      data: { action: revoke ? 'admin.role_revoked' : 'admin.role_granted', actorType: 'system', subjectUserId: user.id, resourceType: 'user_role', resourceId: user.id, diff: { fields: [], meta: { role, via: 'cli' } } },
    });
    // A privilege change rotates trust: existing sessions must sign in again (FR-AUTH-04).
    await tx.authSession.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: 'role_changed' } });
  });
  return user.id;
}

async function main() {
  const [email, role, flag] = process.argv.slice(2);
  if (!email || !role || !(ADMIN_ROLES as readonly string[]).includes(role)) {
    console.error(`Usage: grant-role <email> <${ADMIN_ROLES.join('|')}> [--revoke]`);
    process.exit(2);
  }
  const prisma = new PrismaClient();
  try {
    await grantRole(prisma, email, role as AdminRole, flag === '--revoke');
    console.warn(`${flag === '--revoke' ? 'Revoked' : 'Granted'} ${role}. Existing sessions for this account were signed out.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
}
