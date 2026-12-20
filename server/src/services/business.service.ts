import mongoose from 'mongoose';
import { Business, type IBusiness } from '../models/Business';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { randomToken } from '../utils/crypto';
import { slugify } from '../utils/slug';
import type { CreateBusinessInput, UpdateBusinessInput } from '../validators/business.validator';
import { createAccessToken } from './auth.service';

async function uniqueSlug(name: string): Promise<string> {
  const base = slugify(name) || 'business';
  if (!(await Business.exists({ slug: base }))) return base;
  return `${base}-${randomToken(2)}`;
}

/** Creates the owner's business and links it to the owner in one transaction. */
export async function createBusiness(userId: string, input: CreateBusinessInput) {
  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('User not found');
  if (user.businessId) throw ApiError.conflict('You already have a business');

  if (input.slug && (await Business.exists({ slug: input.slug }))) {
    throw ApiError.conflict('This booking link is already taken');
  }
  const slug = input.slug ?? (await uniqueSlug(input.name));

  const session = await mongoose.startSession();
  try {
    let business: IBusiness | undefined;
    await session.withTransaction(async () => {
      const created = await Business.create([{ ...input, slug, ownerId: user._id }], { session });
      business = created[0]!;
      user.businessId = business._id;
      await user.save({ session });
    });
    if (!business) throw new Error('Business transaction did not run');
    // New access token so the businessId claim is available immediately.
    return { business, accessToken: createAccessToken(user) };
  } finally {
    await session.endSession();
  }
}

export async function getBusiness(businessId: string) {
  const business = await Business.findById(businessId);
  if (!business) throw ApiError.notFound('Business not found');
  return business;
}

export async function updateBusiness(businessId: string, input: UpdateBusinessInput) {
  if (input.slug && (await Business.exists({ slug: input.slug, _id: { $ne: businessId } }))) {
    throw ApiError.conflict('This booking link is already taken');
  }
  const business = await Business.findByIdAndUpdate(businessId, input, { new: true, runValidators: true });
  if (!business) throw ApiError.notFound('Business not found');
  return business;
}
