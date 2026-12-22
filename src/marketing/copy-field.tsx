import { useEffect, useId, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';

/**
 * A read-only value with a copy button. The outcome is announced politely; where the clipboard
 * is unavailable the value is selected so it can be copied by hand.
 */
export const CopyField = ({ label, value }: { label: string; value: string }) => {
  const labelId = useId();
  const valueRef = useRef<HTMLElement>(null);
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const timer = window.setTimeout(() => setStatus('idle'), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus('copied');
    } catch {
      const selection = window.getSelection();
      if (selection && valueRef.current) {
        selection.selectAllChildren(valueRef.current);
      }
      setStatus('failed');
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <span id={labelId} className="text-sm font-medium">
        {label}
      </span>
      <div className="flex items-stretch gap-2">
        <code
          ref={valueRef}
          aria-labelledby={labelId}
          className="min-w-0 flex-1 rounded-md border border-divider bg-raised px-3 py-2 font-mono text-sm break-all select-all"
        >
          {value}
        </code>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-auto min-h-9"
          aria-label={`Copy ${label.toLowerCase()}`}
          onClick={() => void copy()}
        >
          {status === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
          <span aria-hidden>{status === 'copied' ? 'Copied' : 'Copy'}</span>
        </Button>
      </div>
      <p aria-live="polite" className="text-xs text-muted-foreground empty:hidden">
        {status === 'copied' && `${label} copied.`}
        {status === 'failed' &&
          'Copying isn’t available here. The value is selected; copy it by hand.'}
      </p>
    </div>
  );
};
