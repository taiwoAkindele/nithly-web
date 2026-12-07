import { z } from 'zod';

/** Error codes the API may return (SAD §04). Messages never contain sensitive values. */
export const apiErrorCode = z.enum([
  'bad_request',
  'unauthenticated',
  'forbidden',
  'not_found',
  'revision_conflict',
  'rate_limited',
  'internal',
]);

export const apiError = z
  .object({
    error: apiErrorCode,
    message: z.string(),
    requestId: z.string().optional(),
    /** Present on revision_conflict (409): the server's current revision. */
    currentRevision: z.int().min(0).optional(),
  })
  .strict();

export type ApiErrorCode = z.infer<typeof apiErrorCode>;
export type ApiError = z.infer<typeof apiError>;
