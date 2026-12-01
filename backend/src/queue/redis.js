const { URL } = require('url');

const REDIS_URL = process.env.REDIS_URL || 'redis://redis:6379';

function parseRedisUrl(redisUrl) {
  const u = new URL(redisUrl);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    username: u.username || undefined,
    password: u.password || undefined,
    db: u.pathname && u.pathname !== '/' ? Number(u.pathname.slice(1)) : 0,
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  };
}

const bullConnection = parseRedisUrl(REDIS_URL);

module.exports = {
  REDIS_URL,
  bullConnection,
};
