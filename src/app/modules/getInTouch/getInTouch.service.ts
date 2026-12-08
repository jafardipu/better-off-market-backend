import httpStatus from 'http-status';
import { IGetInTouch } from './getInTouch.interface';
import GetInTouch from './getInTouch.models';
import AppError from '../../error/AppError';
import QueryBuilder from '../../class/builder/QueryBuilder';
import {
  ensureManageToken,
  isManageTokenShaped,
  newManageToken,
  sendConfirmationEmail,
  toSubscriptionView,
} from './getInTouch.utils';

// Trimmed, de-duplicated, empty entries dropped.
const cleanList = (values: unknown): string[] =>
  Array.isArray(values)
    ? [...new Set(values.map((value) => String(value ?? '').trim()).filter(Boolean))]
    : [];

// firstName only when one is sent: leaving it out keeps a stored name.
type Preferences = { firstName?: string; counties: string[]; propertyTypes: string[] };

// Same rules as the Zod schemas (which only validate, never transform).
const cleanPreferences = (payload: Partial<IGetInTouch>): Preferences => {
  const firstName = String(payload.firstName ?? '').trim();
  const counties = cleanList(payload.counties);
  const propertyTypes = cleanList(payload.propertyTypes);

  if (firstName.length > 50) {
    throw new AppError(httpStatus.BAD_REQUEST, 'First name must be 50 characters or fewer');
  }
  if (!counties.length) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Please select at least one county');
  }
  if (!propertyTypes.length) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Please select at least one property type');
  }
  return { ...(firstName ? { firstName } : {}), counties, propertyTypes };
};

// Public "notify me about new listings" form. Subscribing again with the same
// email (any letter case) updates that subscription's name, counties and
// property types and reactivates it if it was unsubscribed, instead of failing.
// The manage token is created once and kept on later updates. A confirmation
// email goes out after every save; if it fails, the save still succeeds.
const createGetInTouch = async (payload: IGetInTouch) => {
  const email = String(payload.email ?? '').trim().toLowerCase();
  const preferences = cleanPreferences(payload);

  const upsert = () =>
    GetInTouch.findOneAndUpdate(
      { email },
      {
        $set: { email, ...preferences, isDeleted: false },
        $setOnInsert: { manageToken: newManageToken() },
      },
      {
        upsert: true,
        new: true,
        runValidators: true,
        setDefaultsOnInsert: true,
        // Case-insensitive match, so older mixed-case rows are updated too.
        collation: { locale: 'en', strength: 2 },
      },
    );

  let saved;
  try {
    saved = await upsert();
  } catch (error) {
    // Two submissions of a new email at the same moment: the loser of the
    // insert race hits the unique index; the row exists now, so update it.
    if ((error as { code?: number })?.code !== 11000) throw error;
    saved = await upsert();
  }
  if (!saved) {
    throw new AppError(httpStatus.INTERNAL_SERVER_ERROR, 'Failed to save your subscription');
  }

  // Rows from before tokens existed get one now.
  const manageToken = await ensureManageToken(saved._id, saved.manageToken);
  sendConfirmationEmail({ ...toSubscriptionView(saved), manageToken });

  return toSubscriptionView(saved);
};

// ---- Public manage link: the token is the credential ----

const INVALID_LINK = 'This subscription link is no longer valid.';

// Active subscriptions only (the find hooks hide unsubscribed rows).
const findByManageToken = async (token: string) => {
  if (!isManageTokenShaped(token)) {
    throw new AppError(httpStatus.NOT_FOUND, INVALID_LINK);
  }
  const subscription = await GetInTouch.findOne({ manageToken: token });
  if (!subscription) {
    throw new AppError(httpStatus.NOT_FOUND, INVALID_LINK);
  }
  return subscription;
};

const getManagedSubscription = async (token: string) =>
  toSubscriptionView(await findByManageToken(token));

const updateManagedSubscription = async (token: string, payload: Partial<IGetInTouch>) => {
  const preferences = cleanPreferences(payload);
  if (!isManageTokenShaped(token)) {
    throw new AppError(httpStatus.NOT_FOUND, INVALID_LINK);
  }
  // Conditional on still being active: an unsubscribe in another tab wins.
  const updated = await GetInTouch.findOneAndUpdate(
    { manageToken: token, isDeleted: false },
    { $set: preferences },
    { new: true, runValidators: true },
  );
  if (!updated) {
    throw new AppError(httpStatus.NOT_FOUND, INVALID_LINK);
  }
  return toSubscriptionView(updated);
};

// Unsubscribe: marked inactive (never alerted, manage link then returns 404).
// Subscribing again with the same email reactivates it with the same token.
const unsubscribeManagedSubscription = async (token: string) => {
  if (!isManageTokenShaped(token)) {
    throw new AppError(httpStatus.NOT_FOUND, INVALID_LINK);
  }
  const updated = await GetInTouch.findOneAndUpdate(
    { manageToken: token, isDeleted: false },
    { $set: { isDeleted: true } },
    { new: true },
  );
  if (!updated) {
    throw new AppError(httpStatus.NOT_FOUND, INVALID_LINK);
  }
  return toSubscriptionView(updated);
};

const getAllGetInTouch = async (query: Record<string, any>) => {
  query["isDeleted"] = false;
  const getInTouchModel = new QueryBuilder(GetInTouch.find(), query)
    .search([])
    .filter()
    .paginate()
    .sort()
    .fields();

  const data = await getInTouchModel.modelQuery;
  const meta = await getInTouchModel.countTotal();

  return {
    data,
    meta,
  };
};

const getGetInTouchById = async (id: string) => {
  const result = await GetInTouch.findById(id);
  if (!result || result?.isDeleted) {
    throw new Error('GetInTouch not found!');
  }
  return result;
};

const updateGetInTouch = async (id: string, payload: Partial<IGetInTouch>) => {
  const result = await GetInTouch.findByIdAndUpdate(id, payload, { new: true });
  if (!result) {
    throw new Error('Failed to update GetInTouch');
  }
  return result;
};

const deleteGetInTouch = async (id: string) => {
  const result = await GetInTouch.findByIdAndUpdate(
    id,
    { isDeleted: true },
    { new: true }
  );
  if (!result) {
    throw new AppError(httpStatus.BAD_REQUEST, 'Failed to delete getInTouch');
  }
  return result;
};

export const getInTouchService = {
  createGetInTouch,
  getManagedSubscription,
  updateManagedSubscription,
  unsubscribeManagedSubscription,
  getAllGetInTouch,
  getGetInTouchById,
  updateGetInTouch,
  deleteGetInTouch,
};