import { z } from 'zod';
import { email, optionalPhone, password, personName } from './common';

export const registerSchema = z.object({
  name: personName,
  email,
  password,
  role: z.enum(['owner', 'customer']).default('customer'),
  phone: optionalPhone,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
