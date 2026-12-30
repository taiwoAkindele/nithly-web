import { currencyDigits, type Currency } from '@/api/contracts/contracts';

/** Every currency this browser can name, by code and name. */
export const currencyChoices = (current?: string | null) => {
  const names = new Intl.DisplayNames(undefined, { type: 'currency' });
  const known = Intl.supportedValuesOf('currency');
  const codes = current && !known.includes(current) ? [current, ...known] : known;
  return codes.map((code) => ({ value: code, label: `${code} · ${names.of(code) ?? code}` }));
};

/** A currency with its own number of decimals, for one not recorded with an amount yet. */
export const currencyOf = (code: string): Currency => ({ code, digits: currencyDigits(code) });

/** An amount in a currency's smallest unit, as people read it. */
export const moneyText = (amount: number, { code, digits }: Currency) =>
  new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: code,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount / 10 ** digits);

/** An amount for a text field: digits and a point, nothing else. */
export const amountText = (amount: number, digits: number) =>
  (amount / 10 ** digits).toFixed(digits);

/**
 * What someone typed, in the smallest unit, or null when it isn't an amount in this currency.
 * Read as text, so nothing is lost to rounding.
 */
export const readAmount = (text: string, digits: number) => {
  const [, whole, part = ''] = /^(\d+)(?:\.(\d*))?$/u.exec(text.replaceAll(/[\s,]/gu, '')) ?? [];
  if (whole === undefined || part.length > digits) return null;
  const amount = Number(`${whole}${part.padEnd(digits, '0')}`);
  return Number.isSafeInteger(amount) ? amount : null;
};
