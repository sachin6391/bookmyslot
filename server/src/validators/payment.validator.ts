import { z } from 'zod';

export const verifyPaymentSchema = z.object({
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

export const failPaymentSchema = z.object({
  razorpayOrderId: z.string().min(1),
  reason: z.string().max(300).optional(),
});

/** Only the parts of the Razorpay webhook payload we use. */
export const webhookSchema = z.object({
  event: z.string(),
  payload: z.object({
    payment: z
      .object({
        entity: z.object({
          id: z.string(),
          order_id: z.string(),
          error_description: z.string().nullish(),
        }),
      })
      .optional(),
    order: z.object({ entity: z.object({ id: z.string() }) }).optional(),
    refund: z
      .object({
        entity: z.object({
          id: z.string(),
          payment_id: z.string(),
          amount: z.number().int(),
        }),
      })
      .optional(),
  }),
});

export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
