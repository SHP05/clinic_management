import { Response } from 'express';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  meta?: PaginationMeta;
  errors?: unknown;
  code?: string;
  requestId?: string;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface PaginatedData<T> {
  items: T[];
  meta: PaginationMeta;
}

class ResponseFormatter {
  success<T>(
    res: Response,
    data: T,
    message = 'Success',
    statusCode = 200
  ): Response {
    const response: ApiResponse<T> = {
      success: true,
      message,
      data,
    };
    return res.status(statusCode).json(response);
  }

  paginated<T>(
    res: Response,
    items: T[],
    meta: PaginationMeta,
    message = 'Success'
  ): Response {
    const response: ApiResponse<T[]> = {
      success: true,
      message,
      data: items,
      meta,
    };
    return res.status(200).json(response);
  }

  created<T>(res: Response, data: T, message = 'Created successfully'): Response {
    return this.success(res, data, message, 201);
  }

  noContent(res: Response, message = 'Deleted successfully'): Response {
    return res.status(200).json({ success: true, message });
  }

  error(
    res: Response,
    message: string,
    statusCode = 500,
    code?: string,
    errors?: unknown
  ): Response {
    const response: ApiResponse = {
      success: false,
      message,
      code,
      ...(errors ? { errors } : {}),
    };
    return res.status(statusCode).json(response);
  }
}

export const response = new ResponseFormatter();

// Pagination helper
export function buildPaginationMeta(
  total: number,
  page: number,
  limit: number
): PaginationMeta {
  const totalPages = Math.ceil(total / limit);
  return {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

// Parse pagination query params safely
export function parsePagination(query: Record<string, unknown>): {
  page: number;
  limit: number;
  skip: number;
} {
  const page = Math.max(1, parseInt(String(query['page'] ?? '1'), 10));
  const limit = Math.min(100, Math.max(1, parseInt(String(query['limit'] ?? '20'), 10)));
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}
