import * as React from 'react';

/**
 * The title row of every page in the app shell. The heading takes focus when
 * the page opens, so screen-reader users hear where they are after navigating.
 */
export const PageHeader = ({
  title,
  description,
  badge,
  action,
}: {
  title: string;
  description?: React.ReactNode;
  /** Shown beside the title, such as a preview label. */
  badge?: React.ReactNode;
  action?: React.ReactNode;
}) => {
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    document.title = `${title} · Nithly`;
    headingRef.current?.focus();
  }, [title]);

  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1
            ref={headingRef}
            tabIndex={-1}
            data-slot="page-heading"
            className="text-3xl font-semibold tracking-tight wrap-anywhere"
          >
            {title}
          </h1>
          {badge}
        </div>
        {description && (
          // Links in running text are underlined, not told apart by colour alone (WCAG 1.4.1).
          <p className="max-w-2xl wrap-anywhere text-muted-foreground [&_a]:underline [&_a]:underline-offset-4">
            {description}
          </p>
        )}
      </div>
      {action}
    </div>
  );
};

/** Initials in a circle, for people. */
export const Avatar = ({ initials }: { initials: string }) => {
  return (
    <span
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
      aria-hidden
    >
      {initials}
    </span>
  );
};

/** The first letter in a square, for vaults and items (as in the style reference). */
export const LetterIcon = ({ name }: { name: string }) => {
  return (
    <span
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-primary text-sm font-semibold text-primary-foreground"
      aria-hidden
    >
      {name.charAt(0)}
    </span>
  );
};
