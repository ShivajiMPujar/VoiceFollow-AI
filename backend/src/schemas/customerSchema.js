import { z } from 'zod';

const optionalTrimmed = z
  .string()
  .trim()
  .transform((v) => (v.length === 0 ? null : v))
  .nullable()
  .optional()
  .transform((v) => v ?? null);

export const CreateCustomerSchema = z.object({
  name: z.string().trim().min(2, 'Customer name must be at least 2 characters.').max(150),
  contact_person: optionalTrimmed,
  phone: optionalTrimmed,
  city: optionalTrimmed,
  aliases: z
    .array(z.string().trim().min(1))
    .optional()
    .default([]),
  outstanding_balance: z
    .number()
    .nonnegative('Outstanding balance cannot be negative.')
    .finite()
    .nullable()
    .optional()
    .default(null),
});

export const MatchCustomerRequestSchema = z.object({
  name: z.string().trim().nullable().optional().default(null),
});
