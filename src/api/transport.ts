/**
 * The dashboard's single way to reach the API: requests to `/api/v1` on the API's own origin
 * (`VITE_API_ORIGIN`, fixed at build time), with the session cookie, validated responses, and
 * failures mapped to `ApiFailure`. Feature endpoint modules (each feature’s `api.ts`) call it;
 * nothing else calls `fetch` for the API.
 */
import { redirect } from 'react-router';
import type { z } from 'zod';
import {
  apiBase,
  apiError,
  exportDownload,
  type FormPageQuery,
  type InvitationPageQuery,
  type MemberPageQuery,
  type ResponsePageQuery,
  type WebsitePageQuery,
} from '@/api/contracts/contracts';
import { readApiOrigin } from '@/api/api-origin';

/** The API's base URL. The build has already refused a missing or malformed origin. */
const apiUrl = `${readApiOrigin(import.meta.env['VITE_API_ORIGIN'])}${apiBase}`;

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly requestId?: string,
    /** Messages for individual fields, where the server named them. */
    readonly fields?: Record<string, string>,
    readonly code?: z.infer<typeof apiError>['code'],
  ) {
    super(message);
  }
}

export const request = async <Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  signal: AbortSignal,
  body?: object,
  method = body ? 'POST' : 'GET',
): Promise<z.output<Schema>> => {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      signal,
      // The API's origin differs from the dashboard's; its CORS answers only the dashboard's.
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      method,
      ...(body && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    throw new ApiFailure(503, 'Nithly could not reach the server. Try again.');
  }

  const payload: unknown = await response.json().catch((error: unknown) => {
    if (signal.aborted) {
      throw error;
    }
    return undefined;
  });

  if (!response.ok) {
    const parsed = apiError.safeParse(payload);
    if (parsed.success) {
      throw new ApiFailure(
        response.status,
        parsed.data.message,
        parsed.data.requestId,
        parsed.data.fields,
        parsed.data.code,
      );
    }
    throw new ApiFailure(response.status, 'Nithly could not complete the request. Try again.');
  }

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiFailure(502, 'Nithly received an unexpected response. Try again.');
  }

  return parsed.data;
};

/** The file name the server gave, from Content-Disposition, or a safe default. */
const fileNameOf = (header: string | null) =>
  /filename="([^"\\/]+)"/.exec(header ?? '')?.[1] ?? 'nithly-export';

/** Fetches a single-use download. The code travels in the body, never in an address. */
export const downloadExport = async (ticket: string, signal: AbortSignal) => {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}/exports/download`, {
      signal,
      // The API's origin differs from the dashboard's; its CORS answers only the dashboard's.
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(exportDownload.parse({ ticket })),
    });
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    throw new ApiFailure(503, 'Nithly could not reach the server. Try again.');
  }
  if (!response.ok) {
    const parsed = apiError.safeParse(await response.json().catch(() => undefined));
    throw parsed.success
      ? new ApiFailure(response.status, parsed.data.message, parsed.data.requestId)
      : new ApiFailure(response.status, 'The download didn’t start. Try again.');
  }
  return {
    blob: await response.blob(),
    fileName: fileNameOf(response.headers.get('Content-Disposition')),
  };
};

/** A directory page query as URL parameters, leaving out what is unset. */
export const directoryParams = (
  query:
    MemberPageQuery | InvitationPageQuery | WebsitePageQuery | FormPageQuery | ResponsePageQuery,
) =>
  new URLSearchParams(
    Object.entries(query).flatMap(([key, value]) =>
      value === undefined ? [] : [[key, String(value)]],
    ),
  ).toString();

export const requireAuthentication = async <T>(operation: Promise<T>): Promise<T> => {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 401) {
      throw redirect('/sign-in');
    }
    throw error;
  }
};

export const formFailure = (error: unknown) => {
  if (!(error instanceof ApiFailure)) {
    throw error;
  }
  return {
    message: error.message,
    requestId: error.requestId,
    ...(error.code && { code: error.code }),
  };
};
