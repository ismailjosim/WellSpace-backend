import AppError from '@/helpers/AppError';
import StatusCode from '@/utils/statusCode';

/** Extracts a single string route parameter, rejecting array/empty values. */
export const getRouteParam = (value: string | string[] | undefined, name = 'id'): string => {
  const param = Array.isArray(value) ? value[0] : value;
  if (!param || typeof param !== 'string') {
    throw new AppError(StatusCode.BAD_REQUEST, `Invalid route parameter: ${name}`);
  }
  return param;
};
