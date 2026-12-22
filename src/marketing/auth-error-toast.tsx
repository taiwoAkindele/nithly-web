import { useEffect } from 'react';
import { useToast } from '@/components/ui/toast';

type AuthError = { message: string; requestId?: string | undefined };

export const AuthErrorToast = ({ error }: { error: AuthError | undefined }) => {
  const notify = useToast();
  useEffect(() => {
    if (error) {
      notify({
        title: error.message,
        variant: 'danger',
        ...(error.requestId && { description: `Request ID ${error.requestId}` }),
      });
    }
  }, [error, notify]);
  return null;
};
