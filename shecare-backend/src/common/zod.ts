import { ArgumentMetadata, Body, createParamDecorator, ExecutionContext, Injectable, PipeTransform, Query, applyDecorators } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z } from 'zod';
import { AppError } from './errors';

/** Validates input with a shared Zod schema (packages/validation equivalent: shecare-shared). Unknown keys are rejected. */
@Injectable()
export class ZodValidationPipe<T extends z.ZodType> implements PipeTransform {
  constructor(private readonly schema: T) {}

  transform(value: unknown, _meta?: ArgumentMetadata): z.infer<T> {
    const strict = strictify(this.schema);
    const result = strict.safeParse(value ?? {});
    if (!result.success) {
      throw new AppError(
        'VALIDATION_FAILED',
        'Some fields need attention',
        400,
        result.error.issues.map((i) => ({ field: i.path.join('.') || '(body)', issue: i.message })),
      );
    }
    return result.data as z.infer<T>;
  }
}

/** Objects become strict (forbid unknown keys) recursively at the top level. */
function strictify(schema: z.ZodType): z.ZodType {
  if (schema instanceof z.ZodObject) return schema.strict();
  return schema;
}

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  try {
    return z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' }) as Record<string, unknown>;
  } catch {
    return { type: 'object' };
  }
}

/** `@ZBody(schema)` validates the request body and documents it in OpenAPI from the same schema. */
export function ZBody(schema: z.ZodType) {
  return (target: object, key: string | symbol | undefined, index: number) => {
    Body(new ZodValidationPipe(schema))(target, key, index);
    if (key) {
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      if (descriptor) ApiBody({ schema: jsonSchema(schema) as never })(target, key, descriptor);
    }
  };
}

/** `@ZQuery(schema)` validates the whole query string. */
export function ZQuery(schema: z.ZodType) {
  return (target: object, key: string | symbol | undefined, index: number) => {
    Query(new ZodValidationPipe(schema))(target, key, index);
    if (key && schema instanceof z.ZodObject) {
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      if (descriptor) {
        for (const name of Object.keys(schema.shape)) applyDecorators(ApiQuery({ name, required: false }))(target, key, descriptor);
      }
    }
  };
}

/** UUID path parameter: malformed IDs answer 404 (indistinguishable from "not yours"). */
export const UuidParam = createParamDecorator((name: string, ctx: ExecutionContext) => {
  const value = ctx.switchToHttp().getRequest().params?.[name];
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new AppError('NOT_FOUND', 'Record not found', 404);
  }
  return value.toLowerCase();
});
