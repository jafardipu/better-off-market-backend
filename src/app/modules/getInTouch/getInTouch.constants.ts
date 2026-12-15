// Admin subscriber list (GET /get-in-touch).

// `status` query values → filter. Unsubscribing sets isDeleted: true.
export const SUBSCRIBER_STATUS_FILTERS: Record<string, { isDeleted?: boolean }> = {
  active: { isDeleted: false },
  unsubscribed: { isDeleted: true },
  all: {},
};

export const SUBSCRIBER_SORT_FIELDS = ['createdAt', 'updatedAt', 'email'];

// Phones are matched separately, on digits only (subscriberSearchFilter).
export const SUBSCRIBER_SEARCHABLE_FIELDS = ['email', 'firstName', 'counties', 'propertyTypes'];

export const SUBSCRIBER_DEFAULT_LIMIT = 10;
export const SUBSCRIBER_MAX_LIMIT = 100;
