import Razorpay from 'razorpay';
import { env } from './env';
import { ApiError } from '../utils/ApiError';

export interface CreateOrderParams {
  amount: number; // paise
  currency: string;
  receipt: string;
  notes: Record<string, string>;
}

export interface GatewayOrder {
  id: string;
  amount: number;
  currency: string;
}

export interface RefundParams {
  paymentId: string;
  amount: number; // paise
  receipt: string; // our own reference, shows up in the Razorpay dashboard
  notes: Record<string, string>;
}

export interface GatewayRefund {
  id: string;
  amount: number;
  status: 'pending' | 'processed' | 'failed';
}

/** The gateway calls we need; an interface so tests can swap in a fake. */
export interface PaymentGateway {
  createOrder(params: CreateOrderParams): Promise<GatewayOrder>;
  refundPayment(params: RefundParams): Promise<GatewayRefund>;
}

class RazorpayGateway implements PaymentGateway {
  private client: Razorpay;

  constructor(keyId: string, keySecret: string) {
    this.client = new Razorpay({ key_id: keyId, key_secret: keySecret });
  }

  async createOrder(params: CreateOrderParams): Promise<GatewayOrder> {
    const order = await this.client.orders.create(params);
    return { id: order.id, amount: Number(order.amount), currency: order.currency };
  }

  async refundPayment({ paymentId, amount, receipt, notes }: RefundParams): Promise<GatewayRefund> {
    const refund = await this.client.payments.refund(paymentId, { amount, receipt, notes, speed: 'normal' });
    return { id: refund.id, amount: Number(refund.amount), status: refund.status };
  }
}

let gateway: PaymentGateway | undefined;

/** Why online payments can't run, or null when they can. */
export function paymentsUnavailableReason(): string | null {
  if (gateway) return null;
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    return 'Online payments are not set up yet: add Razorpay test keys (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) to server/.env';
  }
  if (!env.RAZORPAY_KEY_ID.startsWith('rzp_test_')) return 'Only Razorpay TEST keys (rzp_test_...) are allowed in this project';
  return null;
}

export const paymentsEnabled = () => paymentsUnavailableReason() === null;

/** Razorpay's SDK rejects with a plain object, e.g. { statusCode: 401, error: { description } }. */
export function gatewayErrorMessage(err: unknown): string {
  const e = err as { statusCode?: number; error?: { description?: string } } | null;
  if (e?.statusCode === 401) return 'Razorpay rejected the API keys. Check RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server/.env';
  if (e?.statusCode === 400 && e.error?.description) return `Razorpay: ${e.error.description}`;
  return 'Could not start payment, please try again';
}

export function getPaymentGateway(): PaymentGateway {
  if (gateway) return gateway;
  const reason = paymentsUnavailableReason();
  if (reason) throw new ApiError(503, reason);
  gateway = new RazorpayGateway(env.RAZORPAY_KEY_ID!, env.RAZORPAY_KEY_SECRET!); // both checked just above
  return gateway;
}

export function setPaymentGateway(custom: PaymentGateway | undefined): void {
  gateway = custom;
}
