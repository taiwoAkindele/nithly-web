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
import { readAnswer } from '@/api/compatible';
import { pageMemory } from '@/lib/page-memory';

/** The API's base URL. The build has already refused a missing or malformed origin. */
const apiUrl = `${readApiOrigin(import.meta.env['VITE_API_ORIGIN'])}${apiBase}`;

/**
 * Says which contract this dashboard reads, so a server ahead of it answers in full and one ahead
 * of an older dashboard doesn't. Accept needs no preflight, and older servers ignore it.
 */
const accept = 'application/json;v=4';
/** An error code from a newer server is left out; its message still says what happened. */
const errorAnswer = apiError.extend({ code: apiError.shape.code.optional().catch(undefined) });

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

/** Sends JSON, or a file as it is, under the file's own type. */
export const request = async <Schema extends z.ZodType>(
  path: string,
  schema: Schema,
  signal: AbortSignal,
  body?: object | Blob,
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
      headers: {
        Accept: accept,
        ...(body && { 'Content-Type': body instanceof Blob ? body.type : 'application/json' }),
      },
      ...(body && { body: body instanceof Blob ? body : JSON.stringify(body) }),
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
    const parsed = readAnswer(errorAnswer, payload);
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

  const parsed = readAnswer(schema, payload);
  if (!parsed.success) {
    throw new ApiFailure(502, 'Nithly received an unexpected response. Try again.');
  }

  return parsed.data;
};

/** The file name the server gave, from Content-Disposition, or a safe default. */
const fileNameOf = (header: string | null) =>
  /filename="([^"\\/]+)"/.exec(header ?? '')?.[1] ?? 'nithly-export';

/** Fetches a file to save. A body makes it a POST. */
export const requestFile = async (path: string, signal: AbortSignal, body?: object) => {
  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      signal,
      // The API's origin differs from the dashboard's; its CORS answers only the dashboard's.
      credentials: 'include',
      cache: 'no-store',
      redirect: 'error',
      method: body ? 'POST' : 'GET',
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
  if (!response.ok) {
    const parsed = readAnswer(errorAnswer, await response.json().catch(() => undefined));
    throw parsed.success
      ? new ApiFailure(response.status, parsed.data.message, parsed.data.requestId)
      : new ApiFailure(response.status, 'The download didn’t start. Try again.');
  }
  return {
    blob: await response.blob(),
    fileName: fileNameOf(response.headers.get('Content-Disposition')),
  };
};

/** Fetches a single-use download. The code travels in the body, never in an address. */
export const downloadExport = (ticket: string, signal: AbortSignal) =>
  requestFile('/exports/download', signal, exportDownload.parse({ ticket }));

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
      pageMemory.clear();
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
