import { z } from 'zod';

/** "1250.5" -> 125050, using text so no floating-point rounding happens. */
function toPaise(rupees: string): number {
  const [whole, fraction = ''] = rupees.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export const amountInPaise = z
  .string()
  .regex(/^\d{1,7}(\.\d{1,2})?$/, 'Enter an amount such as 1250 or 1250.50.')
  .transform(toPaise)
  .refine((paise) => paise > 0, 'The amount must be more than zero.');

export const todayInIndia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
