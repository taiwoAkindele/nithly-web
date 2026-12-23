import { id } from '@/api/contracts/contracts';

export const invitationReference = (value: unknown) => {
  const parsed = id.safeParse(value);
  return parsed.success ? parsed.data : undefined;
};

export const invitationPath = (reference: string) => `/invitations/${reference}`;

export const authPath = (path: string, reference?: string, status?: 'registered' | 'reset') => {
  const params = new URLSearchParams();
  if (reference) {
    params.set('invite', reference);
  }
  if (status) {
    params.set('status', status);
  }
  return params.size ? `${path}?${params}` : path;
};
