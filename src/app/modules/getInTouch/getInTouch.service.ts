import httpStatus from 'http-status';
import { FilterQuery } from 'mongoose';
import { IGetInTouch } from './getInTouch.interface';
import GetInTouch from './getInTouch.models';
import AppError from '../../error/AppError';
import {
  SUBSCRIBER_DEFAULT_LIMIT,
  SUBSCRIBER_MAX_LIMIT,
  SUBSCRIBER_SORT_FIELDS,
  SUBSCRIBER_STATUS_FILTERS,
} from './getInTouch.constants';
import {
  ensureManageToken,
  isManageTokenShaped,
  newManageToken,
  readPhone,
  saveSubscriberPhone,
  sendConfirmationEmail,
  subscriberSearchFilter,
  toSubscriberRow,
  toSubscriptionView,
} from './getInTouch.utils';
import { sendSmsConfirmation } from '../sms/sms.client';
import { SMS_SUBSCRIPTION_FIELDS } from '../sms/sms.constants';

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

const EMAIL_COLLATION = { locale: 'en', strength: 2 };

// Public "notify me about new listings" form. Subscribing again with the same
// email (any letter case) updates that subscription's name, counties and
// property types and reactivates it if it was unsubscribed, instead of failing.
// The manage token is created once and kept on later updates. A confirmation
// email goes out after every save; if it fails, the save still succeeds.
// Text alerts: a phone that is new for the subscription is saved with a
// consent record (time + IP) and gets the confirmation text; no phone (or
// null/"") keeps the saved one. An unsubscribed email that subscribes again
// starts without texts: its old phone consent ended with the unsubscribe.
const createGetInTouch = async (payload: IGetInTouch, ip = '') => {
  const email = String(payload.email ?? '').trim().toLowerCase();
  const preferences = cleanPreferences(payload);
  const phone = readPhone(payload.phone);

  await GetInTouch.updateOne(
    { email, isDeleted: true },
    { $unset: SMS_SUBSCRIPTION_FIELDS },
    { collation: EMAIL_COLLATION },
  );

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
        collation: EMAIL_COLLATION,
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

  if (phone && (await saveSubscriberPhone(saved._id, phone, ip))) {
    sendSmsConfirmation(phone);
  }
  const view = { ...toSubscriptionView(saved), phone: phone || saved.phone || null };

  // Rows from before tokens existed get one now.
  const manageToken = await ensureManageToken(saved._id, saved.manageToken);
  sendConfirmationEmail({ ...view, manageToken });

  return view;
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

// phone: a new number is saved with a fresh consent record and gets the
// confirmation text; null (or "") removes it with its consent fields (no more
// texts); left out keeps it.
const updateManagedSubscription = async (
  token: string,
  payload: Partial<IGetInTouch> & { phone?: string | null },
  ip = '',
) => {
  const preferences = cleanPreferences(payload);
  const phone = readPhone(payload.phone);
  if (!isManageTokenShaped(token)) {
    throw new AppError(httpStatus.NOT_FOUND, INVALID_LINK);
  }
  // Conditional on still being active: an unsubscribe in another tab wins.
  const updated = await GetInTouch.findOneAndUpdate(
    { manageToken: token, isDeleted: false },
    phone === null ? { $set: preferences, $unset: SMS_SUBSCRIPTION_FIELDS } : { $set: preferences },
    { new: true, runValidators: true },
  );
  if (!updated) {
    throw new AppError(httpStatus.NOT_FOUND, INVALID_LINK);
  }
  if (phone && (await saveSubscriberPhone(updated._id, phone, ip))) {
    sendSmsConfirmation(phone);
  }
  return {
    ...toSubscriptionView(updated),
    phone: phone === undefined ? updated.phone || null : phone,
  };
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

// ---- Admin dashboard ----

const queryString = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

const toPositiveInt = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

// Who subscribed, with everything they entered, plus how many there are.
// statusCounts are always the totals, whatever the search or status filter;
// meta.total is the number of rows matching both.
const getAllGetInTouch = async (query: Record<string, unknown>) => {
  const page = toPositiveInt(query.page, 1);
  const limit = Math.min(toPositiveInt(query.limit, SUBSCRIBER_DEFAULT_LIMIT), SUBSCRIBER_MAX_LIMIT);
  const status = queryString(query.status) || 'active';
  const sortBy = queryString(query.sortBy) || 'createdAt';
  const sortOrder = (queryString(query.sortOrder) || 'desc').toLowerCase();

  if (!Object.keys(SUBSCRIBER_STATUS_FILTERS).includes(status)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `status must be one of: ${Object.keys(SUBSCRIBER_STATUS_FILTERS).join(', ')}`,
    );
  }
  if (!SUBSCRIBER_SORT_FIELDS.includes(sortBy)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `sortBy must be one of: ${SUBSCRIBER_SORT_FIELDS.join(', ')}`,
    );
  }
  if (sortOrder !== 'asc' && sortOrder !== 'desc') {
    throw new AppError(httpStatus.BAD_REQUEST, 'sortOrder must be asc or desc');
  }

  const direction = sortOrder === 'asc' ? 1 : -1;
  const filter: FilterQuery<IGetInTouch> = {
    ...SUBSCRIBER_STATUS_FILTERS[status],
    ...subscriberSearchFilter(queryString(query.searchTerm)),
  };

  const [rows, total, active, unsubscribed] = await Promise.all([
    GetInTouch.find(filter)
      .setOptions({ includeDeleted: true })
      // _id as a tie-breaker keeps pagination stable.
      .sort({ [sortBy]: direction, _id: direction })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    GetInTouch.countDocuments(filter),
    GetInTouch.countDocuments(SUBSCRIBER_STATUS_FILTERS.active),
    GetInTouch.countDocuments(SUBSCRIBER_STATUS_FILTERS.unsubscribed),
  ]);

  return {
    data: {
      subscribers: rows.map(toSubscriberRow),
      statusCounts: { all: active + unsubscribed, active, unsubscribed },
    },
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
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