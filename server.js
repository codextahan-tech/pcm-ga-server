const express = require("express");
const cors = require("cors");
const morgan = require("morgan");
require("dotenv").config();

const connectDB = require("./config/database");
const { configureCloudinary } = require("./config/cloudinary");
const staffRoutes = require("./routes/staffRoutes");
const userRoutes = require("./routes/userRoutes");
const programmeRoutes = require("./routes/programmeRoutes");
const eventRoutes = require("./routes/eventRoutes");
const pcmTvRoutes = require("./routes/pcmTvRoutes");
const resourceRoutes = require("./routes/resourceRoutes");
const pcmSynodeNewsRoutes = require("./routes/pcmSynodeNewsRoutes");
const pcmBoardDepartmentNewsRoutes = require("./routes/pcmBoardDepartmentNewsRoutes");
const pcmGaNewsRoutes = require("./routes/pcmGaNewsRoutes");
const errorHandler = require("./middleware/errorHandler");
const createAdminUser = require("./config/initAdmin");
const cache = require("./config/redis");

const app = express();

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors());
app.use(morgan("dev"));

configureCloudinary();

// Routes
app.use("/api/staff", staffRoutes);
app.use("/api/users", userRoutes);
app.use("/api/programmes", programmeRoutes);
app.use("/api/events", eventRoutes);
app.use("/api/pcm-tv", pcmTvRoutes);
app.use("/api/resources", resourceRoutes);
app.use("/api/pcm-synode-news", pcmSynodeNewsRoutes);
app.use("/api/pcm-board-department-news", pcmBoardDepartmentNewsRoutes);
app.use("/api/pcm-ga-news", pcmGaNewsRoutes);

// Health check
app.get("/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Server is running",
    timestamp: new Date().toISOString(),
    services: {
      database: "connected",
      redis: cache.isEnabled() ? "connected" : "disabled",
      cloudinary: "configured",
    },
  });
});

// Redis status endpoint
app.get("/api/redis-status", async (req, res) => {
  const status = {
    enabled: cache.isEnabled(),
    status: cache.getStatus(),
    hasUrl: !!process.env.UPSTASH_REDIS_URL,
    environment: process.env.NODE_ENV,
  };

  if (cache.isEnabled()) {
    try {
      await cache.set(
        "health-check",
        {
          timestamp: new Date().toISOString(),
          status: "ok",
        },
        10,
      );

      const data = await cache.get("health-check");
      status.test = "success";
      status.data = data;
    } catch (error) {
      status.test = "failed";
      status.error = error.message;
    }
  }

  res.status(200).json(status);
});

app.use(errorHandler);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found",
  });
});

// ============================================
// ✅ FIX: Database connection for serverless
// ============================================
let dbConnected = false;

const connectDatabase = async () => {
  if (!dbConnected) {
    try {
      await connectDB();
      await createAdminUser();
      dbConnected = true;
      console.log("✅ Database connected for serverless");
    } catch (error) {
      console.error("❌ Database connection failed:", error.message);
    }
  }
};

// ============================================
// ✅ FIX: Export for Vercel Serverless
// ============================================
module.exports = async (req, res) => {
  await connectDatabase();
  return app(req, res);
};

// ============================================
// ✅ Local Development Server
// ============================================
if (process.env.NODE_ENV !== "production") {
  const PORT = process.env.PORT || 5000;

  const startServer = async () => {
    try {
      await connectDatabase();
      app.listen(PORT, () => {
        console.log(`✅ Server is running on port ${PORT}`);
        console.log(`📍 Environment: ${process.env.NODE_ENV || "development"}`);
        console.log(`🗄️  Redis: ${cache.isEnabled() ? "enabled" : "disabled"}`);
      });
    } catch (error) {
      console.error("Failed to start server:", error);
      process.exit(1);
    }
  };

  startServer();

  process.on("SIGTERM", () => {
    console.log("Shutting down...");
    process.exit(0);
  });

  process.on("SIGINT", () => {
    console.log("Shutting down...");
    process.exit(0);
  });
}
