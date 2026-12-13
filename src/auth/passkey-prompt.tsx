/**
 * PLACEHOLDER passkey prompt.
 *
 * Stands in for the browser's own passkey sheet until WebAuthn is wired up
 * (SEC §04). It is labelled as simulated everywhere it appears, offers only
 * the synthetic passkeys this demo device holds, and returns the chosen
 * passkey's ID. It proves nothing by itself: the caller's service decides
 * whether that passkey belongs to the right account.
 */
import * as React from 'react';

export type PasskeyFailure = 'cancelled' | 'unsupported' | 'unavailable';
export type PasskeyOutcome = { ok: true; passkeyId: string } | { ok: false; error: PasskeyFailure };

export type PasskeyRequest = {
  /** Why the passkey is needed, shown in the prompt. */
  purpose: string;
};

type PasskeyPrompt = (request: PasskeyRequest) => Promise<PasskeyOutcome>;

const PasskeyPromptDialog = React.lazy(async () => ({
  default: (await import('./passkey-prompt-dialog')).PasskeyPromptDialog,
}));

const PasskeyPromptContext = React.createContext<PasskeyPrompt | null>(null);

/** For tests only: the next prompt fails at once with this outcome. */
let injectedFailure: PasskeyFailure | undefined;
export const failNextPasskeyPrompt = (failure: PasskeyFailure | undefined) => {
  injectedFailure = failure;
};

type Pending = PasskeyRequest & { resolve: (outcome: PasskeyOutcome) => void };

export const PasskeyPromptProvider = ({ children }: { children: React.ReactNode }) => {
  const [pending, setPending] = React.useState<Pending>();
  const pendingRef = React.useRef<Pending | undefined>(undefined);

  const settle = React.useCallback((outcome: PasskeyOutcome) => {
    const current = pendingRef.current;
    pendingRef.current = undefined;
    setPending(undefined);
    current?.resolve(outcome);
  }, []);

  const request = React.useCallback<PasskeyPrompt>(
    (passkeyRequest) => {
      if (injectedFailure) {
        const error = injectedFailure;
        injectedFailure = undefined;
        return Promise.resolve({ ok: false, error });
      }
      // Only one prompt at a time, as browsers do: a new request cancels the old one.
      settle({ ok: false, error: 'cancelled' });
      return new Promise<PasskeyOutcome>((resolve) => {
        const next = { ...passkeyRequest, resolve };
        pendingRef.current = next;
        setPending(next);
      });
    },
    [settle],
  );

  // Never leave a caller waiting after the provider goes away.
  React.useEffect(() => () => settle({ ok: false, error: 'cancelled' }), [settle]);

  // The dialog loads on the first prompt and then stays mounted, so closing animates.
  const [used, setUsed] = React.useState(false);
  if (pending && !used) setUsed(true);

  return (
    <PasskeyPromptContext.Provider value={request}>
      {children}
      {used ? (
        <React.Suspense fallback={null}>
          <PasskeyPromptDialog purpose={pending?.purpose} settle={settle} />
        </React.Suspense>
      ) : null}
    </PasskeyPromptContext.Provider>
  );
};

/** Asks the (simulated) device for a passkey. */
export const usePasskeyPrompt = (): PasskeyPrompt => {
  const context = React.useContext(PasskeyPromptContext);
  if (!context) throw new Error('usePasskeyPrompt needs the PasskeyPromptProvider');
  return context;
};
