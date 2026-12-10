export function databaseReady(connect) {
  return async function waitForDatabase(_req, res, next) {
    try {
      await connect();
      next();
    } catch (error) {
      res.set('Retry-After', '5');
      next(error);
    }
  };
}
