/**
 * Structured error classes for ChargeMap
 * 
 * Following Node.js best practices:
 * - Custom error types for better classification
 * - Operational vs programmer error distinction
 * - Proper stack trace capture
 */

export class AppError extends Error {
  constructor(message, code, statusCode = 500) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.statusCode = statusCode;
    this.isOperational = true;
    
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ProviderError extends AppError {
  constructor(provider, message, statusCode = 502) {
    super(`Provider ${provider}: ${message}`, `PROVIDER_${provider.toUpperCase()}`, statusCode);
    this.provider = provider;
  }
}

export class RateLimitError extends ProviderError {
  constructor(provider, retryAfterMs) {
    super(provider, `Rate limited - retry after ${retryAfterMs}ms`, 429);
    this.retryAfterMs = retryAfterMs;
  }
}

export class NotFoundError extends AppError {
  constructor(resource = 'Resource') {
    super(`${resource} not found`, 'NOT_FOUND', 404);
  }
}

export class ValidationError extends AppError {
  constructor(message) {
    super(`Validation error: ${message}`, 'VALIDATION_ERROR', 400);
  }
}

export class CacheError extends AppError {
  constructor(message) {
    super(`Cache error: ${message}`, 'CACHE_ERROR', 500);
  }
}
