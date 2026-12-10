import mongoose from 'mongoose';
import { env } from './env.js';
import { ApiError } from '../utils/ApiError.js';

function failureCategory(error) {
  const code = error.code || error.cause?.code;

  if (code === 18) {
    return 'authentication';
  }

  if (['ENOTFOUND', 'EAI_AGAIN'].includes(code)) {
    return 'dns';
  }

  if (/Selection|Network|Timeout/.test(error.name || '')) {
    return 'network_or_timeout';
  }

  return 'connection_failed';
}

export function createDatabaseConnector(driver = mongoose) {
  let pending = null;

  return async function ensureDatabase() {
    if (driver.connection.readyState === 1) {
      return driver.connection;
    }

    if (!pending) {
      pending = Promise.resolve()
        .then(() => {
          return driver.connect(env.MONGO_URI, {
            serverSelectionTimeoutMS: 10000,
            maxPoolSize: 10,
            bufferCommands: false,
          });
        })
        .then(() => {
          return driver.connection;
        })
        .catch((error) => {
          console.error(
            JSON.stringify({
              event: 'database_connection_failed',
              category: failureCategory(error),
              type: error.name || 'Error',
            }),
          );

          throw new ApiError(
            503,
            'DATABASE_UNAVAILABLE',
            'The database is temporarily unavailable. Please try again shortly.',
          );
        })
        .finally(() => {
          pending = null;
        });
    }

    return pending;
  };
}

export const connectDatabase = createDatabaseConnector();
