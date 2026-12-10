import app from './app.js';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';

await connectDatabase();
app.listen(env.PORT, () => {
  return console.info(`EventDesk API listening on port ${env.PORT}`);
});
