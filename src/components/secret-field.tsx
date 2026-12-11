import * as React from 'react';
import { CheckIcon, CopyIcon, EyeIcon, EyeOffIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { CLIPBOARD_CLEAR_SECONDS, copyThenClear } from '@/vault/clipboard';

const MASK = '••••••••••••';
const COPIED_MS = 2000;

/**
 * Shows one stored value, masked by default (PRD P-04).
 * - The mask has a fixed length, so it never hints at the real length.
 * - Reveal and copy act on this field only, and only on a user action.
 * - Re-masks when the tab is hidden or the component unmounts (PRD §03).
 * - Copy feedback is visible and announced to screen readers. The value is never
 *   put into notifications, logs or the DOM while masked. The clipboard is
 *   emptied again after a while, as far as the browser allows.
 * - `masked={false}` is for values that are not secret, such as a username:
 *   shown as they are, with Copy only.
 */
const SecretField = ({
  label,
  value,
  compact = false,
  masked = true,
  multiline = false,
  className,
}: {
  label: string;
  value: string;
  compact?: boolean;
  masked?: boolean;
  multiline?: boolean;
  className?: string;
}) => {
  const [revealed, setRevealed] = React.useState(false);
  const [copyState, setCopyState] = React.useState<'idle' | 'copied' | 'failed'>('idle');
  const valueId = React.useId();

  React.useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') setRevealed(false);
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  React.useEffect(() => {
    if (copyState === 'idle') return;
    const timeoutId = window.setTimeout(() => setCopyState('idle'), COPIED_MS);
    return () => window.clearTimeout(timeoutId);
  }, [copyState]);

  const copy = async () => {
    try {
      await copyThenClear(value);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };

  const shown = revealed || !masked;

  return (
    <div
      className={cn('flex min-w-0 items-center gap-1', multiline && 'flex-wrap gap-2', className)}
    >
      <span
        id={valueId}
        className={cn(
          'min-w-0 text-[0.9375rem]',
          multiline
            ? 'min-h-20 basis-full rounded-md bg-background p-4 break-words whitespace-pre-wrap'
            : 'flex-1 truncate',
          masked && (!multiline || !shown) && 'font-mono',
          !shown && 'tracking-wider text-muted-foreground',
        )}
        aria-label={shown ? undefined : `${label}, hidden`}
      >
        {shown ? value : MASK}
      </span>
      {masked && (
        <Button
          variant="ghost"
          size={compact ? 'sm' : 'default'}
          onClick={() => setRevealed((isRevealed) => !isRevealed)}
          aria-pressed={revealed}
          aria-label={`${revealed ? 'Hide' : 'Show'} ${label}`}
          className="px-2.5"
        >
          {revealed ? <EyeOffIcon aria-hidden /> : <EyeIcon aria-hidden />}
          <span aria-hidden>{revealed ? 'Hide' : 'Show'}</span>
        </Button>
      )}
      <Button
        variant="ghost"
        size={compact ? 'sm' : 'default'}
        onClick={copy}
        aria-label={`Copy ${label}`}
        className={cn('px-2.5', copyState === 'copied' && 'text-success')}
      >
        {copyState === 'copied' ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
        <span aria-hidden>{copyState === 'copied' ? 'Copied' : 'Copy'}</span>
      </Button>
      <span role="status" className="sr-only">
        {copyState === 'copied'
          ? `${label} copied. The clipboard clears in ${CLIPBOARD_CLEAR_SECONDS} seconds.`
          : copyState === 'failed'
            ? `Could not copy ${label}`
            : ''}
      </span>
    </div>
  );
};

export { SecretField };
