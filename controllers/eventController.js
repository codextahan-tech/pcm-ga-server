const Event = require("../models/eventModel");
const cloudinary = require("cloudinary").v2;
const { uploadToCloudinary } = require("../config/cloudinary");
const cache = require("../config/redis");
const mongoose = require("mongoose");

// Cache keys
const CACHE_KEYS = {
  ALL: "events:all",
  BY_ID: (id) => `event:${id}`,
  PAST: "events:past",
  FUTURE: "events:future",
  ONGOING: "events:ongoing",
  VERSION: "events:version", // ← NEW: Cache version key
};

// Cache duration: 5 minutes
const CACHE_DURATION = 300;

// ============================================
// HELPER: Update cache version
// ============================================
const updateCacheVersion = async () => {
  try {
    const newVersion = Date.now().toString();
    await cache.set(CACHE_KEYS.VERSION, newVersion, 3600);
    console.log(`🔄 Events cache version updated to: ${newVersion}`);
    return newVersion;
  } catch (error) {
    console.error("❌ Error updating cache version:", error);
    return null;
  }
};

// ============================================
// HELPER: Get current cache version
// ============================================
const getCacheVersion = async () => {
  try {
    const version = await cache.get(CACHE_KEYS.VERSION);
    return version || Date.now().toString();
  } catch (error) {
    console.error("❌ Error getting cache version:", error);
    return Date.now().toString();
  }
};

// ============================================
// HELPER: Find event by ID or eventId
// ============================================
const findEvent = async (id) => {
  const isValidObjectId = mongoose.Types.ObjectId.isValid(id);

  if (isValidObjectId) {
    const event = await Event.findById(id);
    if (event) return event;
  }

  return await Event.findOne({ eventId: id });
};

// ============================================
// CLEAR ALL EVENT CACHES
// ============================================
const clearEventCache = async () => {
  try {
    await cache.deletePattern("event:*");
    await cache.deletePattern("events:*");
    await cache.delete("events:all");
    await cache.delete("events:past");
    await cache.delete("events:future");
    await cache.delete("events:ongoing");
    await updateCacheVersion(); // ← NEW: Update version
    console.log("🗑️ All event caches cleared + version updated");
  } catch (error) {
    console.error("❌ Error clearing event cache:", error);
  }
};

// ============================================
// GET CACHE VERSION (New endpoint)
// ============================================
exports.getCacheVersion = async (req, res, next) => {
  try {
    const version = await getCacheVersion();
    res.status(200).json({
      success: true,
      version: version,
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET ALL EVENTS
// ============================================
exports.getAllEvents = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";

    if (!forceRefresh) {
      const cachedData = await cache.get(CACHE_KEYS.ALL);
      if (cachedData) {
        console.log(`⚡ Cache HIT! ${cachedData.length} events from Redis`);
        const version = await getCacheVersion();
        return res.status(200).json({
          success: true,
          fromCache: true,
          count: cachedData.length,
          data: cachedData,
          version: version, // ← NEW: Include version
        });
      }
    }

    console.log("🐌 Cache MISS. Querying database...");
    const events = await Event.find().sort({ dateFrom: -1 });

    await cache.set(CACHE_KEYS.ALL, events, CACHE_DURATION);
    console.log(`💾 ${events.length} events cached`);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: events.length,
      data: events,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET PAST EVENTS
// ============================================
exports.getPastEvents = async (req, res, next) => {
  try {
    const cachedData = await cache.get(CACHE_KEYS.PAST);
    if (cachedData) {
      console.log(`⚡ Past events from Redis (${cachedData.length})`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        count: cachedData.length,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const now = new Date();
    const events = await Event.find({
      dateTo: { $lt: now },
      isPublished: true,
    }).sort({ dateTo: -1 });

    await cache.set(CACHE_KEYS.PAST, events, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: events.length,
      data: events,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET FUTURE EVENTS
// ============================================
exports.getFutureEvents = async (req, res, next) => {
  try {
    const cachedData = await cache.get(CACHE_KEYS.FUTURE);
    if (cachedData) {
      console.log(`⚡ Future events from Redis (${cachedData.length})`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        count: cachedData.length,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const now = new Date();
    const events = await Event.find({
      dateFrom: { $gt: now },
      isPublished: true,
    }).sort({ dateFrom: 1 });

    await cache.set(CACHE_KEYS.FUTURE, events, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: events.length,
      data: events,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET ONGOING EVENTS
// ============================================
exports.getOngoingEvents = async (req, res, next) => {
  try {
    const cachedData = await cache.get(CACHE_KEYS.ONGOING);
    if (cachedData) {
      console.log(`⚡ Ongoing events from Redis (${cachedData.length})`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        count: cachedData.length,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const now = new Date();
    const events = await Event.find({
      dateFrom: { $lte: now },
      dateTo: { $gte: now },
      isPublished: true,
    }).sort({ dateFrom: 1 });

    await cache.set(CACHE_KEYS.ONGOING, events, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: events.length,
      data: events,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET EVENT BY ID
// ============================================
exports.getEventById = async (req, res, next) => {
  try {
    const cacheKey = CACHE_KEYS.BY_ID(req.params.id);
    const cachedData = await cache.get(cacheKey);

    if (cachedData) {
      console.log(`⚡ Event ${req.params.id} from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const event = await findEvent(req.params.id);

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    event.views += 1;
    await event.save();

    await cache.set(cacheKey, event, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: event,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// CREATE EVENT
// ============================================
exports.createEvent = async (req, res, next) => {
  try {
    const {
      title,
      description,
      imageUrl,
      dateFrom,
      dateTo,
      location,
      isPublished,
    } = req.body;

    if (!title || !description || !dateFrom || !dateTo || !location) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    const fromDate = new Date(dateFrom);
    const toDate = new Date(dateTo);

    if (fromDate > toDate) {
      return res.status(400).json({
        success: false,
        message: "Start date cannot be after end date",
      });
    }

    const event = new Event({
      title,
      description,
      imageUrl: imageUrl || "",
      dateFrom: fromDate,
      dateTo: toDate,
      location,
      isPublished: isPublished !== undefined ? isPublished : true,
    });

    await event.save();
    console.log(`✅ Event created: ${event.eventId}`);

    await clearEventCache();

    const version = await getCacheVersion();

    res.status(201).json({
      success: true,
      message: "Event created successfully",
      data: event,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Create event error:", error);
    next(error);
  }
};

// ============================================
// UPDATE EVENT
// ============================================
exports.updateEvent = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      title,
      description,
      imageUrl,
      dateFrom,
      dateTo,
      location,
      isPublished,
    } = req.body;

    console.log(`🔍 Looking for event: ${id}`);

    const event = await findEvent(id);

    if (!event) {
      console.log(`❌ Event not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    console.log(`✅ Found event: ${event.eventId}`);

    if (dateFrom && dateTo) {
      const fromDate = new Date(dateFrom);
      const toDate = new Date(dateTo);
      if (fromDate > toDate) {
        return res.status(400).json({
          success: false,
          message: "Start date cannot be after end date",
        });
      }
    }

    if (title) event.title = title;
    if (description) event.description = description;
    if (imageUrl !== undefined) event.imageUrl = imageUrl;
    if (dateFrom) event.dateFrom = new Date(dateFrom);
    if (dateTo) event.dateTo = new Date(dateTo);
    if (location) event.location = location;
    if (isPublished !== undefined) event.isPublished = isPublished;

    await event.save();
    console.log(`✅ Event updated: ${event.eventId}`);

    await clearEventCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Event updated successfully",
      data: event,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Update event error:", error);
    next(error);
  }
};

// ============================================
// DELETE EVENT
// ============================================
exports.deleteEvent = async (req, res, next) => {
  try {
    const { id } = req.params;

    console.log(`🔍 Looking for event to delete: ${id}`);

    const event = await findEvent(id);

    if (!event) {
      console.log(`❌ Event not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "Event not found",
      });
    }

    console.log(`✅ Found event to delete: ${event.eventId}`);

    await event.deleteOne();
    console.log(`🗑️ Event deleted: ${event.eventId}`);

    await clearEventCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Event deleted successfully",
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Delete event error:", error);
    next(error);
  }
};

// ============================================
// GET EVENTS STATS
// ============================================
exports.getEventStats = async (req, res, next) => {
  try {
    const now = new Date();

    const [total, past, future, ongoing] = await Promise.all([
      Event.countDocuments(),
      Event.countDocuments({ dateTo: { $lt: now }, isPublished: true }),
      Event.countDocuments({ dateFrom: { $gt: now }, isPublished: true }),
      Event.countDocuments({
        dateFrom: { $lte: now },
        dateTo: { $gte: now },
        isPublished: true,
      }),
    ]);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: {
        total,
        past,
        future,
        ongoing,
      },
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};
