import { cn } from '@/lib/utils';

/** Up to two initials from a name, or the first letter of the fallback (an email address). */
export const initialsOf = (name: string | null | undefined, fallback = '') => {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...fallback][0]?.toUpperCase() ?? '';
  return words
    .slice(0, 2)
    .map((word) => [...word][0])
    .join('')
    .toUpperCase();
};

/** The name a person chose, or their email address until they set one. */
export const displayName = ({
  firstName,
  lastName,
  email,
}: {
  firstName: string;
  lastName: string;
  email: string;
}) => [firstName, lastName].filter(Boolean).join(' ') || email;

const sizes = { sm: 'size-7 text-xs', md: 'size-8 text-xs', lg: 'size-14 text-lg' } as const;

/**
 * Initials on a tinted badge. People are round and workspaces are square, so the two
 * never read as the same thing. The light theme uses the darker brand step for contrast.
 */
export const Initials = ({
  text,
  kind,
  size = 'md',
  className,
}: {
  text: string;
  kind: 'person' | 'workspace';
  size?: keyof typeof sizes;
  className?: string;
}) => (
  <span
    aria-hidden
    className={cn(
      'flex shrink-0 items-center justify-center bg-primary/12 font-semibold text-link light:text-primary-hover',
      kind === 'person' ? 'rounded-full' : 'rounded-sm',
      sizes[size],
      className,
    )}
  >
    {text}
  </span>
);
