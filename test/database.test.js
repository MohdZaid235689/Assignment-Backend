import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.MONGO_URI ||= 'mongodb://127.0.0.1:27017/database-tests';
process.env.JWT_SECRET ||= 'database-tests-only-not-a-production-key';
const { createDatabaseConnector } = await import('../src/config/db.js');
const { databaseReady } = await import('../src/middleware/database.js');
const { errorHandler } = await import('../src/middleware/errorHandler.js');

test('cold requests share one database connection and warm requests reuse it', async () => {
  let attempts = 0;
  let resolveConnection;
  const driver = {
    connection: { readyState: 0 },
    connect(_uri, options) {
      attempts += 1;
      assert.equal(options.bufferCommands, false);

      return new Promise((resolve) => {
        resolveConnection = () => {
          driver.connection.readyState = 1;
          resolve(driver);
        };
      });
    },
  };
  const connect = createDatabaseConnector(driver);
  const first = connect();
  const second = connect();
  await Promise.resolve();
  assert.equal(attempts, 1);
  resolveConnection();
  await Promise.all([first, second]);
  await connect();
  assert.equal(attempts, 1);
});

test('failed cold connection returns a safe retryable service error and can retry', async () => {
  let attempts = 0;
  const driver = {
    connection: { readyState: 0 },
    async connect() {
      attempts += 1;
      const error = new Error('mongodb://private-host password=never-log');
      error.name = 'MongoServerSelectionError';
      throw error;
    },
  };
  const connect = createDatabaseConnector(driver);
  const previous = console.error;
  const logs = [];
  console.error = (message) => {
    logs.push(message);
  };

  try {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await assert.rejects(connect(), (error) => {
        return error.status === 503 && error.code === 'DATABASE_UNAVAILABLE';
      });
    }
    assert.equal(attempts, 2);
    assert.ok(!logs.join('').includes('private-host'));
    assert.ok(logs.join('').includes('network_or_timeout'));
  } finally {
    console.error = previous;
  }
});

test('database middleware waits before continuing and preserves safe 503 responses', async () => {
  let release;
  let continued = false;
  const wait = databaseReady(() => {
    return new Promise((resolve) => {
      release = resolve;
    });
  });
  const pending = wait({}, {}, () => {
    continued = true;
  });
  assert.equal(continued, false);
  release();
  await pending;
  assert.equal(continued, true);

  const { ApiError } = await import('../src/utils/ApiError.js');
  const failure = new ApiError(503, 'DATABASE_UNAVAILABLE', 'Database unavailable.');
  const response = {
    headers: {},
    set(key, value) {
      this.headers[key] = value;
    },
    status(value) {
      this.statusCode = value;
      return this;
    },
    json(body) {
      this.body = body;
    },
  };
  const previous = console.error;
  console.error = () => {};

  try {
    await databaseReady(async () => {
      throw failure;
    })({}, response, (error) => {
      errorHandler(error, { requestId: 'test' }, response, () => {});
    });
    assert.equal(response.statusCode, 503);
    assert.equal(response.body.error.code, 'DATABASE_UNAVAILABLE');
    assert.equal(response.headers['Retry-After'], '5');
  } finally {
    console.error = previous;
  }
});
