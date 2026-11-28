import { HttpException, HttpStatus } from '@nestjs/common';

/** Domain error with a stable machine-readable code, rendered as the standard error envelope (§16.1). */
export class AppError extends HttpException {
  constructor(
    public readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly details?: unknown,
  ) {
    super({ code, message, details }, status);
  }
}

export const Errors = {
  /** 404 is also returned for resources owned by someone else (never reveal existence, §16.1). */
  notFound: (entity = 'Record') => new AppError('NOT_FOUND', `${entity} not found`, HttpStatus.NOT_FOUND),
  unauthorized: (code = 'UNAUTHORIZED', message = 'Please sign in to continue') => new AppError(code, message, HttpStatus.UNAUTHORIZED),
  forbidden: (code = 'FORBIDDEN', message = 'You do not have permission to do this') => new AppError(code, message, HttpStatus.FORBIDDEN),
  conflict: (code: string, message: string, details?: unknown) => new AppError(code, message, HttpStatus.CONFLICT, details),
  versionConflict: (current: number) =>
    new AppError('VERSION_CONFLICT', 'This record was changed elsewhere. Reload to see the latest version before saving.', HttpStatus.CONFLICT, { currentVersion: current }),
  invalid: (code: string, message: string, details?: unknown) => new AppError(code, message, HttpStatus.UNPROCESSABLE_ENTITY, details),
  badRequest: (code: string, message: string, details?: unknown) => new AppError(code, message, HttpStatus.BAD_REQUEST, details),
  tooMany: (message = 'Too many attempts. Please wait a moment and try again.') => new AppError('RATE_LIMITED', message, HttpStatus.TOO_MANY_REQUESTS),
  unavailable: (code: string, message: string) => new AppError(code, message, HttpStatus.SERVICE_UNAVAILABLE),
};
