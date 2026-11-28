import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { Permission } from 'shecare-shared';
import type { AuthUser } from './request-context';
import { Errors } from './errors';

export const IS_PUBLIC = 'shecare:public';
export const ALLOW_UNVERIFIED = 'shecare:allowUnverified';
export const REQUIRED_PERMISSIONS = 'shecare:permissions';
export const PUBLIC_CACHEABLE = 'shecare:publicCacheable';

/** No session required (public website content, auth entry points). */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Signed-in but email not yet verified is fine (account, sessions, privacy and deletion). Health data needs verification. */
export const AllowUnverified = () => SetMetadata(ALLOW_UNVERIFIED, true);
/** Admin RBAC (deny by default). */
export const RequirePermission = (...permissions: Permission[]) => SetMetadata(REQUIRED_PERMISSIONS, permissions);
/** Public, non-personal responses that a CDN/browser may cache (articles, symptom catalog, plans). */
export const PublicCacheable = (seconds = 300) => SetMetadata(PUBLIC_CACHEABLE, seconds);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest().user as AuthUser | undefined;
  if (!user) throw Errors.unauthorized();
  return user;
});

export const OptionalUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser | undefined => ctx.switchToHttp().getRequest().user);
