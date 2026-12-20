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

/** The only gateway call we need; an interface so tests can swap in a fake. */
export interface PaymentGateway {
  createOrder(params: CreateOrderParams): Promise<GatewayOrder>;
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
