import * as React from 'react';
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, XIcon } from 'lucide-react';
import { Toast as ToastPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

/**
 * Brief notifications ("Saved", "Item deleted"). Built on Radix Toast, which
 * announces them to screen readers and pauses on hover/focus.
 * Never put a secret value in a notification.
 */
type ToastVariant = 'success' | 'info' | 'danger';
type ToastInput = {
  title: string;
  description?: string;
  variant?: ToastVariant;
  retainOn?: 'locked' | 'signed-out';
};
type ToastItem = ToastInput & { id: number; open: boolean };
/** Toasts never outlive the account they were shown for. */
type ToastScope = { status: string; account?: string | undefined };

const ToastContext = React.createContext<((toast: ToastInput) => void) | null>(null);

const icons = { success: CircleCheckIcon, info: InfoIcon, danger: CircleAlertIcon } as const;
const iconColor = {
  success: 'text-success',
  info: 'text-link',
  danger: 'text-destructive',
} as const;

const isError = (toast: ToastInput) => toast.variant === 'danger';

/**
 * At most one success or info notification is on screen: a newer one closes
 * the earlier ones, which screen readers have already announced, so they never
 * pile up over the page on a narrow screen. Errors are never closed by a newer
 * notification; they stay until dismissed or timed out.
 */
export const supersede = (toasts: readonly ToastItem[], incoming: ToastInput): ToastItem[] => {
  const next = toasts.map((toast) =>
    isError(incoming) || isError(toast) ? toast : { ...toast, open: false },
  );
  // Keep the three latest closed ones for their exit animation, but never let them accumulate.
  const closing = new Set(next.filter(({ open }) => !open).slice(-3));
  return next.filter((toast) => toast.open || closing.has(toast));
};

const ToastProvider = ({ children, scope }: { children: React.ReactNode; scope?: ToastScope }) => {
  const [state, setState] = React.useState<{ scope: ToastScope | undefined; toasts: ToastItem[] }>({
    scope,
    toasts: [],
  });
  if (state.scope !== scope) {
    const toasts =
      state.scope?.account === scope?.account
        ? state.toasts.filter((toast) => toast.retainOn && toast.retainOn === scope?.status)
        : [];
    setState({ scope, toasts });
  }
  const toasts = state.scope === scope ? state.toasts : [];
  const nextId = React.useRef(0);

  const notify = React.useCallback(
    (toast: ToastInput) => {
      const id = nextId.current++;
      setState((current) =>
        current.scope === scope
          ? { scope, toasts: [...supersede(current.toasts, toast), { ...toast, id, open: true }] }
          : current,
      );
    },
    [scope],
  );

  const close = (id: number) =>
    setState((current) => ({
      ...current,
      toasts: current.toasts.map((toast) => (toast.id === id ? { ...toast, open: false } : toast)),
    }));
  const remove = (id: number) =>
    setState((current) => ({
      ...current,
      toasts: current.toasts.filter((toast) => toast.id !== id),
    }));

  return (
    <ToastContext.Provider value={notify}>
      <ToastPrimitive.Provider swipeDirection="down" duration={5000}>
        {children}
        {toasts.map((t) => {
          const variant = t.variant ?? 'info';
          const Icon = icons[variant];
          return (
            <ToastPrimitive.Root
              key={t.id}
              open={t.open}
              type={variant === 'danger' ? 'foreground' : 'background'}
              onOpenChange={(open) => (open ? undefined : close(t.id))}
              onAnimationEnd={() => (!t.open ? remove(t.id) : undefined)}
              className="flex items-start gap-3 rounded-md border border-divider bg-raised p-4 text-foreground shadow-2xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-4 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[swipe=end]:animate-out"
            >
              <Icon className={cn('mt-0.5 size-5 shrink-0', iconColor[variant])} aria-hidden />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <ToastPrimitive.Title className="font-semibold">{t.title}</ToastPrimitive.Title>
                {t.description && (
                  <ToastPrimitive.Description className="text-[0.9375rem] text-muted-foreground">
                    {t.description}
                  </ToastPrimitive.Description>
                )}
              </div>
              <ToastPrimitive.Close
                aria-label="Dismiss notification"
                className="-mt-2 -mr-2 inline-flex size-(--control-min-height) shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
              >
                <XIcon className="size-5" aria-hidden />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}
        <ToastPrimitive.Viewport
          label="Notifications ({hotkey})"
          className="fixed inset-x-2 bottom-2 z-[100] flex flex-col gap-2 outline-none sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-96 [body:has([data-cover-toasts][data-state=open])_&]:z-40"
        />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
};

const useToast = (): ((toast: ToastInput) => void) => {
  const notify = React.useContext(ToastContext);
  if (!notify) throw new Error('useToast must be used inside <ToastProvider>');
  return notify;
};

export { ToastProvider, useToast };
