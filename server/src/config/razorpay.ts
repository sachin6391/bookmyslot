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

export function getPaymentGateway(): PaymentGateway {
  if (gateway) return gateway;
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new ApiError(503, 'Online payments are not configured (set Razorpay test keys)');
  }
  if (!env.RAZORPAY_KEY_ID.startsWith('rzp_test_')) {
    throw new ApiError(503, 'Only Razorpay TEST keys are allowed in this project');
  }
  gateway = new RazorpayGateway(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET);
  return gateway;
}

export function setPaymentGateway(custom: PaymentGateway | undefined): void {
  gateway = custom;
}
