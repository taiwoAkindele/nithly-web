import markOnDark from '@/assets/brand/v2/nithly-mark-dark.svg';
import markOnLight from '@/assets/brand/v2/nithly-mark-primary.svg';
import logoOnDark from '@/assets/brand/v2/nithly-logo-dark.svg';
import logoOnLight from '@/assets/brand/v2/nithly-logo-primary.svg';

/**
 * The Nithly logo for the current theme. Both images are rendered and CSS shows
 * the right one, so there is no flash when the theme changes.
 * At this height it is 124px wide: the brand guide asks for at least 120.
 */
const Logo = () => (
  <>
    <img src={logoOnLight} alt="Nithly" className="h-9 w-auto dark:hidden" />
    <img src={logoOnDark} alt="Nithly" className="hidden h-9 w-auto dark:block" />
  </>
);

/** The symbol alone, where the logo doesn't fit. Its link names it. */
const Mark = () => (
  <>
    <img src={markOnLight} alt="" className="h-7 w-auto dark:hidden" />
    <img src={markOnDark} alt="" className="hidden h-7 w-auto dark:block" />
  </>
);

export { Logo, Mark };
