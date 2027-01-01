export const pick = <T extends Record<string, unknown>, K extends keyof T>(
  obj: T,
  keys: K[]
): Partial<T> => {
  const finalObj: Partial<T> = {};
  for (const key of keys) {
    if (obj && Object.hasOwnProperty.call(obj, key)) {
      finalObj[key] = obj[key];
    }
  }
  return finalObj;
};

const BOOLEAN_FILTER_FIELDS = new Set([
  'isRead',
  'isBooked',
  'isDeleted',
  'isMfaEnabled',
  'requiresPrescription',
]);

const EXACT_FILTER_FIELDS = new Set([
  'status',
  'paymentStatus',
  'followUpStatus',
  'type',
  'role',
  'gender',
  'verificationStatus',
  'doctorId',
  'patientId',
  'scheduleId',
  'appointmentId',
  'userId',
  'recipientId',
]);

export function buildWhereCondition<T extends object>(
  searchableFields?: (keyof T)[],
  params?: Record<string, any>
): Record<string, any> {
  if (!params || Object.keys(params).length === 0) {
    return {};
  }

  const { searchTerm, startDateTime, endDateTime, ...filterData } = params;
  const andConditions: any[] = [];

  // Search term condition
  if (searchTerm && searchableFields && searchableFields.length > 0) {
    andConditions.push({
      OR: searchableFields.map((field) => ({
        [field]: {
          contains: searchTerm,
          mode: 'insensitive',
        },
      })),
    });
  }

  // Date range filter for startDateTime
  if (startDateTime) {
    andConditions.push({
      startDateTime: {
        gte: new Date(startDateTime),
      },
    });
  }

  // Date range filter for endDateTime
  if (endDateTime) {
    andConditions.push({
      endDateTime: {
        lte: new Date(endDateTime),
      },
    });
  }

  // Dynamic filters: coerce boolean query strings and exact-match enums/IDs
  if (Object.keys(filterData).length > 0) {
    Object.keys(filterData).forEach((key) => {
      const value = filterData[key];

      if (value === null || value === undefined || value === '') {
        return;
      }

      if (BOOLEAN_FILTER_FIELDS.has(key)) {
        if (value === true || value === 'true') {
          andConditions.push({ [key]: true });
        } else if (value === false || value === 'false') {
          andConditions.push({ [key]: false });
        }
        return;
      }

      if (EXACT_FILTER_FIELDS.has(key) || typeof value !== 'string') {
        andConditions.push({ [key]: value });
        return;
      }

      andConditions.push({
        [key]: {
          contains: value,
          mode: 'insensitive',
        },
      });
    });
  }

  return andConditions.length > 0 ? { AND: andConditions } : {};
}
