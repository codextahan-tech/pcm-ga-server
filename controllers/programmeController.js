const Programme = require("../models/programmeModel");
const cache = require("../config/redis");
const mongoose = require("mongoose");

// Cache keys
const CACHE_KEYS = {
  ALL: "programmes:all",
  BY_ID: (id) => `programme:${id}`,
  BY_CATEGORY: (category) => `programme:category:${category}`,
  RECENT: "programmes:recent",
  PUBLISHED: "programmes:published",
  VERSION: "programmes:version", // ← NEW: Cache version key
};

// Cache duration: 5 minutes
const CACHE_DURATION = 300;

// ============================================
// HELPER: Update cache version
// ============================================
const updateCacheVersion = async () => {
  try {
    const newVersion = Date.now().toString();
    await cache.set(CACHE_KEYS.VERSION, newVersion, 3600); // Store for 1 hour
    console.log(`🔄 Cache version updated to: ${newVersion}`);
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
// HELPER: Find programme by ID or programmeId
// ============================================
const findProgramme = async (id) => {
  const isValidObjectId = mongoose.Types.ObjectId.isValid(id);

  if (isValidObjectId) {
    const programme = await Programme.findById(id);
    if (programme) return programme;
  }

  return await Programme.findOne({ programmeId: id });
};

// ============================================
// CLEAR ALL PROGRAMME CACHES
// ============================================
const clearProgrammeCache = async () => {
  try {
    await cache.deletePattern("programme:*");
    await cache.deletePattern("programmes:*");
    await cache.delete("programmes:all");
    await cache.delete("programmes:published");
    await cache.delete("programmes:recent");
    // Update version when cache is cleared
    await updateCacheVersion();
    console.log("🗑️ All programme caches cleared + version updated");
  } catch (error) {
    console.error("❌ Error clearing programme cache:", error);
  }
};

// ============================================
// GET ALL PROGRAMMES
// ============================================
exports.getAllProgrammes = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";

    if (!forceRefresh) {
      const cachedData = await cache.get(CACHE_KEYS.ALL);

      if (cachedData) {
        console.log(`⚡ Cache HIT! ${cachedData.length} programmes from Redis`);
        // Include version in response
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
    const programmes = await Programme.find().sort({ createdAt: -1 });

    await cache.set(CACHE_KEYS.ALL, programmes, CACHE_DURATION);
    console.log(`💾 ${programmes.length} programmes cached`);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: programmes.length,
      data: programmes,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET PUBLISHED PROGRAMMES
// ============================================
exports.getPublishedProgrammes = async (req, res, next) => {
  try {
    const cachedData = await cache.get(CACHE_KEYS.PUBLISHED);

    if (cachedData) {
      console.log("⚡ Cache HIT! Published programmes from Redis");
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        count: cachedData.length,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const programmes = await Programme.find({ isPublished: true })
      .sort({ createdAt: -1 })
      .limit(10);

    await cache.set(CACHE_KEYS.PUBLISHED, programmes, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: programmes.length,
      data: programmes,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET RECENT PROGRAMMES
// ============================================
exports.getRecentProgrammes = async (req, res, next) => {
  try {
    const limit = parseInt(req.query.limit) || 5;
    const cacheKey = `${CACHE_KEYS.RECENT}:${limit}`;

    const cachedData = await cache.get(cacheKey);
    if (cachedData) {
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const programmes = await Programme.find({ isPublished: true })
      .sort({ createdAt: -1 })
      .limit(limit);

    await cache.set(cacheKey, programmes, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: programmes,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET PROGRAMME BY ID
// ============================================
exports.getProgrammeById = async (req, res, next) => {
  try {
    const cacheKey = CACHE_KEYS.BY_ID(req.params.id);
    const cachedData = await cache.get(cacheKey);

    if (cachedData) {
      console.log(`⚡ Programme ${req.params.id} from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const programme = await findProgramme(req.params.id);

    if (!programme) {
      return res.status(404).json({
        success: false,
        message: "Programme not found",
      });
    }

    programme.views += 1;
    await programme.save();

    await cache.set(cacheKey, programme, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: programme,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET PROGRAMMES BY CATEGORY
// ============================================
exports.getProgrammesByCategory = async (req, res, next) => {
  try {
    const { category } = req.params;
    const cacheKey = CACHE_KEYS.BY_CATEGORY(category);

    const cachedData = await cache.get(cacheKey);
    if (cachedData) {
      console.log(`⚡ ${category} from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        count: cachedData.length,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const programmes = await Programme.find({
      category: category,
      isPublished: true,
    }).sort({ createdAt: -1 });

    await cache.set(cacheKey, programmes, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: programmes.length,
      data: programmes,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET CATEGORIES
// ============================================
exports.getCategories = async (req, res, next) => {
  try {
    const categories = [
      "Youth And Women",
      "Mission And Evangelism",
      "Project And Development",
      "Education And Formation",
      "Relief And Emergency Response",
      "Leadership Capacity Building",
      "Church Community Development",
    ];

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: categories,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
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
// CREATE PROGRAMME
// ============================================
exports.createProgramme = async (req, res, next) => {
  try {
    const {
      category,
      title,
      content,
      imageUrl,
      postDate,
      author,
      isPublished,
    } = req.body;

    if (!category || !title || !content) {
      return res.status(400).json({
        success: false,
        message: "Category, title, and content are required",
      });
    }

    const programme = new Programme({
      category,
      title,
      content,
      imageUrl: imageUrl || "",
      postDate: postDate || new Date(),
      author: author || "Admin",
      isPublished: isPublished !== undefined ? isPublished : true,
    });

    await programme.save();
    console.log(`✅ Programme created: ${programme.programmeId}`);

    // Clear cache and update version
    await clearProgrammeCache();

    const version = await getCacheVersion();

    res.status(201).json({
      success: true,
      message: "Programme created successfully",
      data: programme,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Create programme error:", error);
    next(error);
  }
};

// ============================================
// UPDATE PROGRAMME
// ============================================
exports.updateProgramme = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      category,
      title,
      content,
      imageUrl,
      postDate,
      author,
      isPublished,
    } = req.body;

    console.log(`🔍 Looking for programme: ${id}`);

    const programme = await findProgramme(id);

    if (!programme) {
      console.log(`❌ Programme not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "Programme not found",
      });
    }

    console.log(`✅ Found programme: ${programme.programmeId}`);

    if (category) programme.category = category;
    if (title) programme.title = title;
    if (content) programme.content = content;
    if (imageUrl !== undefined) programme.imageUrl = imageUrl;
    if (postDate) programme.postDate = postDate;
    if (author) programme.author = author;
    if (isPublished !== undefined) programme.isPublished = isPublished;

    await programme.save();
    console.log(`✅ Programme updated: ${programme.programmeId}`);

    // Clear cache and update version
    await clearProgrammeCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Programme updated successfully",
      data: programme,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Update programme error:", error);
    next(error);
  }
};

// ============================================
// DELETE PROGRAMME
// ============================================
exports.deleteProgramme = async (req, res, next) => {
  try {
    const { id } = req.params;

    console.log(`🔍 Looking for programme to delete: ${id}`);

    const programme = await findProgramme(id);

    if (!programme) {
      console.log(`❌ Programme not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "Programme not found",
      });
    }

    console.log(`✅ Found programme to delete: ${programme.programmeId}`);

    await programme.deleteOne();
    console.log(`🗑️ Programme deleted: ${programme.programmeId}`);

    // Clear cache and update version
    await clearProgrammeCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Programme deleted successfully",
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Delete programme error:", error);
    next(error);
  }
};
