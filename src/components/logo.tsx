import logoOnDark from '@/assets/brand/nithly-logo-dark.svg';
import logoOnLight from '@/assets/brand/nithly-logo-light.svg';
import { cn } from '@/lib/utils';

/**
 * The Nithly logo for the current theme. Both images are rendered and CSS shows
 * the right one, so there is no flash when the theme changes.
 * "logo-dark" is the artwork for dark backgrounds (light wordmark).
 */
const Logo = ({ className }: { className?: string }) => {
  return (
    <>
      <img src={logoOnDark} alt="Nithly" className={cn('h-8 w-auto light:hidden', className)} />
      <img
        src={logoOnLight}
        alt="Nithly"
        className={cn('hidden h-8 w-auto light:block', className)}
      />
    </>
  );
};

export { Logo };
