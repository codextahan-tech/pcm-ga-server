const Redis = require("ioredis");

let redis = null;
let isRedisReady = false;
let connectionAttempts = 0;
const MAX_ATTEMPTS = 3;

// Get Redis client - Supports BOTH Upstash and Local
const getRedisClient = () => {
  const upstashUrl = process.env.UPSTASH_REDIS_URL;

  // ============================================
  // OPTION 1: Use Upstash Cloud Redis (if URL exists and is valid)
  // ============================================
  if (upstashUrl && upstashUrl.startsWith("redis://")) {
    // Return existing client if ready
    if (redis && redis.status === "ready") {
      return redis;
    }

    if (redis && redis.status !== "ready") {
      console.log(`⏳ Upstash Redis status: ${redis.status}`);
      return null;
    }

    if (connectionAttempts > MAX_ATTEMPTS) {
      console.log(`⚠️ Max Redis connection attempts reached (${MAX_ATTEMPTS})`);
      return null;
    }

    console.log(
      `🔗 Connecting to Upstash Redis... (attempt ${connectionAttempts + 1})`,
    );
    connectionAttempts++;

    try {
      redis = new Redis(upstashUrl, {
        retryStrategy: (times) => {
          if (times > 2) {
            console.log(`⚠️ Stopping Redis retry after ${times} attempts`);
            return null;
          }
          const delay = Math.min(times * 100, 1000);
          console.log(`🔄 Redis retry ${times} in ${delay}ms`);
          return delay;
        },
        maxRetriesPerRequest: 1,
        connectTimeout: 5000,
        commandTimeout: 3000,
        keepAlive: 10000,
        lazyConnect: true,
        tls: {
          rejectUnauthorized: false,
        },
      });

      redis.on("connect", () => {
        console.log("✅ Upstash Redis connected successfully!");
        isRedisReady = true;
        connectionAttempts = 0;
      });

      redis.on("ready", () => {
        console.log("✅ Upstash Redis is ready");
        isRedisReady = true;
        connectionAttempts = 0;
      });

      redis.on("error", (error) => {
        console.error("❌ Upstash Redis error:", error.message);
        isRedisReady = false;
      });

      redis.on("close", () => {
        console.log("⚠️ Upstash Redis connection closed");
        isRedisReady = false;
      });

      return redis;
    } catch (error) {
      console.error(
        "❌ Failed to create Upstash Redis connection:",
        error.message,
      );
      return null;
    }
  }

  // ============================================
  // OPTION 2: Use Local Redis (fallback)
  // ============================================
  console.log("🔗 Connecting to Local Redis...");

  // Return existing client if ready
  if (redis && redis.status === "ready") {
    return redis;
  }

  if (redis && redis.status !== "ready") {
    console.log(`⏳ Local Redis status: ${redis.status}`);
    return null;
  }

  try {
    redis = new Redis({
      host: process.env.REDIS_HOST || "localhost",
      port: parseInt(process.env.REDIS_PORT) || 6379,
      password: process.env.REDIS_PASSWORD || undefined,
      db: parseInt(process.env.REDIS_DB) || 0,
      retryStrategy: (times) => {
        if (times > 3) {
          console.log(`⚠️ Stopping local Redis retry after ${times} attempts`);
          return null;
        }
        const delay = Math.min(times * 100, 1000);
        console.log(`🔄 Local Redis retry ${times} in ${delay}ms`);
        return delay;
      },
      maxRetriesPerRequest: 2,
      connectTimeout: 3000,
      commandTimeout: 2000,
      keepAlive: 30000,
      lazyConnect: false,
    });

    redis.on("connect", () => {
      console.log("✅ Local Redis connected successfully!");
      isRedisReady = true;
    });

    redis.on("ready", () => {
      console.log("✅ Local Redis is ready");
      isRedisReady = true;
    });

    redis.on("error", (error) => {
      console.error("❌ Local Redis error:", error.message);
      isRedisReady = false;
    });

    redis.on("close", () => {
      console.log("⚠️ Local Redis connection closed");
      isRedisReady = false;
    });

    // Test connection immediately for local
    redis
      .ping()
      .then(() => {
        console.log("✅ Local Redis ping successful!");
        isRedisReady = true;
      })
      .catch((err) => {
        console.error("❌ Local Redis ping failed:", err.message);
        isRedisReady = false;
      });

    return redis;
  } catch (error) {
    console.error("❌ Failed to create Local Redis connection:", error.message);
    isRedisReady = false;
    return null;
  }
};

// ============================================
// Cache functions
// ============================================
const cache = {
  set: async (key, value, expiryInSeconds = 300) => {
    try {
      const client = getRedisClient();
      if (!client || !isRedisReady) {
        return null;
      }

      const stringValue =
        typeof value === "object" ? JSON.stringify(value) : String(value);
      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error("Redis set timeout")), 3000);
      });

      const setPromise = expiryInSeconds
        ? client.set(key, stringValue, "EX", expiryInSeconds)
        : client.set(key, stringValue);

      const result = await Promise.race([setPromise, timeoutPromise]);
      isRedisReady = true;
      return result;
    } catch (error) {
      console.error(`❌ Cache set error (${key}):`, error.message);
      isRedisReady = false;
      return null;
    }
  },

  get: async (key) => {
    try {
      const client = getRedisClient();
      if (!client || !isRedisReady) {
        return null;
      }

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error("Redis get timeout")), 3000);
      });

      const getPromise = client.get(key);
      const value = await Promise.race([getPromise, timeoutPromise]);

      if (!value) return null;
      isRedisReady = true;

      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    } catch (error) {
      console.error(`❌ Cache get error (${key}):`, error.message);
      isRedisReady = false;
      return null;
    }
  },

  delete: async (key) => {
    try {
      const client = getRedisClient();
      if (!client || !isRedisReady) return null;

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error("Redis delete timeout")), 3000);
      });

      const deletePromise = client.del(key);
      return await Promise.race([deletePromise, timeoutPromise]);
    } catch (error) {
      console.error(`❌ Cache delete error (${key}):`, error.message);
      return null;
    }
  },

  deletePattern: async (pattern) => {
    try {
      const client = getRedisClient();
      if (!client || !isRedisReady) return null;

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(
          () => reject(new Error("Redis deletePattern timeout")),
          3000,
        );
      });

      const keysPromise = client.keys(pattern);
      const keys = await Promise.race([keysPromise, timeoutPromise]);

      if (keys && keys.length > 0) {
        const delPromise = client.del(keys);
        return await Promise.race([delPromise, timeoutPromise]);
      }
      return 0;
    } catch (error) {
      console.error(
        `❌ Cache deletePattern error (${pattern}):`,
        error.message,
      );
      return null;
    }
  },

  exists: async (key) => {
    try {
      const client = getRedisClient();
      if (!client || !isRedisReady) return false;

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error("Redis exists timeout")), 3000);
      });

      const existsPromise = client.exists(key);
      const result = await Promise.race([existsPromise, timeoutPromise]);
      return result === 1;
    } catch (error) {
      console.error(`❌ Cache exists error (${key}):`, error.message);
      return false;
    }
  },

  expire: async (key, seconds) => {
    try {
      const client = getRedisClient();
      if (!client || !isRedisReady) return null;

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error("Redis expire timeout")), 3000);
      });

      const expirePromise = client.expire(key, seconds);
      return await Promise.race([expirePromise, timeoutPromise]);
    } catch (error) {
      console.error(`❌ Cache expire error (${key}):`, error.message);
      return null;
    }
  },

  clear: async () => {
    try {
      const client = getRedisClient();
      if (!client || !isRedisReady) return null;

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error("Redis clear timeout")), 3000);
      });

      const clearPromise = client.flushall();
      return await Promise.race([clearPromise, timeoutPromise]);
    } catch (error) {
      console.error("❌ Cache clear error:", error.message);
      return null;
    }
  },

  isEnabled: () => {
    const hasUpstash =
      process.env.UPSTASH_REDIS_URL &&
      process.env.UPSTASH_REDIS_URL.startsWith("redis://");
    const hasLocal = process.env.REDIS_HOST || process.env.REDIS_PORT;
    return !!(hasUpstash || hasLocal);
  },

  getStatus: () => {
    if (!redis) return "not_initialized";
    return redis.status || "unknown";
  },

  reconnect: async () => {
    try {
      if (redis) {
        await redis.quit();
        redis = null;
        isRedisReady = false;
      }
      connectionAttempts = 0;
      const client = getRedisClient();
      return !!client;
    } catch (error) {
      console.error("❌ Redis reconnect error:", error.message);
      return false;
    }
  },
};

console.log("🚀 Redis configured (supports Upstash + Local)");

// Graceful shutdown
const shutdown = async () => {
  if (redis) {
    console.log("🔄 Closing Redis connection...");
    try {
      await redis.quit();
    } catch (e) {}
    console.log("✅ Redis connection closed");
  }
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

module.exports = cache;
