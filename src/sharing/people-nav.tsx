import { NavLink } from 'react-router';
import { cn } from '@/lib/utils';

const links = [
  ['/people', 'Trusted People'],
  ['/people/shared-by-me', 'Shared by me'],
  ['/people/shared-with-me', 'Shared with me'],
] as const;
export const PeopleNav = () => (
  <nav aria-label="People" className="mb-6 flex flex-wrap gap-1 border-b border-divider pb-2">
    {links.map(([path, name]) => (
      <NavLink
        key={path}
        to={path}
        end
        className={({ isActive }) =>
          cn(
            'inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium no-underline hover:bg-hover',
            isActive ? 'bg-hover text-foreground' : 'text-muted-foreground hover:text-foreground',
          )
        }
      >
        {name}
      </NavLink>
    ))}
  </nav>
);
