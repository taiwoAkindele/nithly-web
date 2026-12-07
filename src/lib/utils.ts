import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge class names, letting later Tailwind classes win over earlier ones. */
export const cn = (...inputs: ClassValue[]): string => {
  return twMerge(clsx(inputs));
};
