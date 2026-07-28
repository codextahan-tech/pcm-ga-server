const Resource = require("../models/resourceModel");
const cache = require("../config/redis");
const mongoose = require("mongoose");
const {
  extractFileId,
  getDownloadLink,
  getViewLink,
  getFileNameFromUrl,
} = require("../utils/googleDriveHelper");

// Cache keys
const CACHE_KEYS = {
  ALL: "resources:all",
  BY_ID: (id) => `resource:${id}`,
  BY_CATEGORY: (category) => `resource:category:${category}`,
  VERSION: "resources:version", // ← NEW: Cache version key
};

const sendResponse = (res, status, data) => {
  if (!res.headersSent) {
    return res.status(status).json(data);
  }
  return data;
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
    console.log(`🔄 Resources cache version updated to: ${newVersion}`);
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
// CLEAR ALL RESOURCE CACHES
// ============================================
const clearResourceCache = async () => {
  try {
    await cache.deletePattern("resource:*");
    await cache.deletePattern("resources:*");
    await cache.delete("resources:all");
    await updateCacheVersion(); // ← NEW: Update version
    console.log("🗑️ All resource caches cleared + version updated");
  } catch (error) {
    console.error("❌ Error clearing resource cache:", error);
  }
};

// ============================================
// HELPER: Find resource by ID or resourceId
// ============================================
const findResource = async (id) => {
  const isValidObjectId = mongoose.Types.ObjectId.isValid(id);

  if (isValidObjectId) {
    const resource = await Resource.findById(id);
    if (resource) return resource;
  }

  return await Resource.findOne({ resourceId: id });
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
// GET ALL RESOURCES
// ============================================
exports.getAllResources = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";

    if (!forceRefresh) {
      const cachedData = await cache.get(CACHE_KEYS.ALL);
      if (cachedData) {
        console.log(`⚡ Cache HIT! ${cachedData.length} resources from Redis`);
        const version = await getCacheVersion();
        return sendResponse(res, 200, {
          success: true,
          fromCache: true,
          count: cachedData.length,
          data: cachedData,
          version: version, // ← NEW: Include version
        });
      }
    }

    console.log("🐌 Cache MISS. Querying database...");
    const resources = await Resource.find().sort({ createdAt: -1 });

    await cache.set(CACHE_KEYS.ALL, resources, CACHE_DURATION);
    console.log(`💾 ${resources.length} resources cached`);

    const version = await getCacheVersion();

    return sendResponse(res, 200, {
      success: true,
      count: resources.length,
      data: resources,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET RESOURCE BY ID
// ============================================
exports.getResourceById = async (req, res, next) => {
  try {
    const cacheKey = CACHE_KEYS.BY_ID(req.params.id);
    const cachedData = await cache.get(cacheKey);

    if (cachedData) {
      console.log(`⚡ Resource ${req.params.id} from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const resource = await findResource(req.params.id);

    if (!resource) {
      return res.status(404).json({
        success: false,
        message: "Resource not found",
      });
    }

    resource.views += 1;
    await resource.save();

    await cache.set(cacheKey, resource, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: resource,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET RESOURCES BY CATEGORY
// ============================================
exports.getResourcesByCategory = async (req, res, next) => {
  try {
    const { category } = req.params;
    const cacheKey = CACHE_KEYS.BY_CATEGORY(category);

    const cachedData = await cache.get(cacheKey);
    if (cachedData) {
      console.log(`⚡ ${category} resources from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        count: cachedData.length,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const resources = await Resource.find({
      category: category,
      isPublished: true,
    }).sort({ createdAt: -1 });

    await cache.set(cacheKey, resources, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: resources.length,
      data: resources,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// DOWNLOAD RESOURCE - Google Drive
// ============================================
exports.downloadResource = async (req, res, next) => {
  try {
    const resource = await findResource(req.params.id);

    if (!resource) {
      return res.status(404).json({
        success: false,
        message: "Resource not found",
      });
    }

    if (!resource.pdfFile || !resource.pdfFile.driveUrl) {
      return res.status(404).json({
        success: false,
        message: "PDF file not found for this resource",
      });
    }

    resource.downloads += 1;
    await resource.save();

    const fileId = extractFileId(resource.pdfFile.driveUrl);
    let downloadUrl = resource.pdfFile.driveUrl;

    if (fileId) {
      downloadUrl = getDownloadLink(fileId);
    } else {
      if (!downloadUrl.includes("export=download")) {
        const separator = downloadUrl.includes("?") ? "&" : "?";
        downloadUrl = `${downloadUrl}${separator}export=download`;
      }
    }

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: {
        driveUrl: resource.pdfFile.driveUrl,
        downloadUrl: downloadUrl,
        fileName: resource.pdfFile.fileName || `${resource.title}.pdf`,
        fileId: fileId,
        downloads: resource.downloads,
      },
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Download resource error:", error);
    next(error);
  }
};

// ============================================
// VIEW RESOURCE PDF - Google Drive
// ============================================
exports.viewResource = async (req, res, next) => {
  try {
    const resource = await findResource(req.params.id);

    if (!resource) {
      return res.status(404).json({
        success: false,
        message: "Resource not found",
      });
    }

    if (!resource.pdfFile || !resource.pdfFile.driveUrl) {
      return res.status(404).json({
        success: false,
        message: "PDF file not found for this resource",
      });
    }

    resource.views += 1;
    await resource.save();

    const fileId = extractFileId(resource.pdfFile.driveUrl);
    let viewUrl = resource.pdfFile.driveUrl;

    if (fileId) {
      viewUrl = getViewLink(fileId);
    }

    res.redirect(viewUrl);
  } catch (error) {
    console.error("❌ View resource error:", error);
    next(error);
  }
};

// ============================================
// CREATE RESOURCE
// ============================================
exports.createResource = async (req, res, next) => {
  try {
    const {
      title,
      description,
      imageUrl,
      category,
      isDownloadable,
      uploadedBy,
      isPublished,
      driveUrl,
    } = req.body;

    if (!title || !description || !category) {
      return res.status(400).json({
        success: false,
        message: "Title, description, and category are required",
      });
    }

    let pdfData = {};

    if (driveUrl) {
      const fileId = extractFileId(driveUrl);
      const fileName = getFileNameFromUrl(driveUrl);

      pdfData = {
        driveUrl: driveUrl,
        fileName: fileName,
        fileId: fileId || null,
      };
    }

    const resource = new Resource({
      title,
      description,
      imageUrl: imageUrl || "",
      category,
      pdfFile: pdfData,
      isDownloadable: isDownloadable !== undefined ? isDownloadable : true,
      uploadedBy: uploadedBy || "Admin",
      isPublished: isPublished !== undefined ? isPublished : true,
    });

    await resource.save();
    console.log(`✅ Resource created: ${resource.resourceId}`);

    await clearResourceCache();

    const version = await getCacheVersion();

    res.status(201).json({
      success: true,
      message: "Resource created successfully",
      data: resource,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Create resource error:", error);
    next(error);
  }
};

// ============================================
// UPDATE RESOURCE
// ============================================
exports.updateResource = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      title,
      description,
      imageUrl,
      category,
      isDownloadable,
      uploadedBy,
      isPublished,
      driveUrl,
    } = req.body;

    console.log(`🔍 Looking for resource: ${id}`);

    const resource = await findResource(id);

    if (!resource) {
      console.log(`❌ Resource not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "Resource not found",
      });
    }

    console.log(`✅ Found resource: ${resource.resourceId}`);

    if (title) resource.title = title;
    if (description) resource.description = description;
    if (imageUrl !== undefined) resource.imageUrl = imageUrl;
    if (category) resource.category = category;
    if (isDownloadable !== undefined) resource.isDownloadable = isDownloadable;
    if (uploadedBy) resource.uploadedBy = uploadedBy;
    if (isPublished !== undefined) resource.isPublished = isPublished;

    if (driveUrl) {
      const fileId = extractFileId(driveUrl);
      const fileName = getFileNameFromUrl(driveUrl);

      resource.pdfFile = {
        driveUrl: driveUrl,
        fileName: fileName,
        fileId: fileId || null,
      };
    }

    await resource.save();
    console.log(`✅ Resource updated: ${resource.resourceId}`);

    await clearResourceCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Resource updated successfully",
      data: resource,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Update resource error:", error);
    next(error);
  }
};

// ============================================
// DELETE RESOURCE
// ============================================
exports.deleteResource = async (req, res, next) => {
  try {
    const { id } = req.params;

    console.log(`🔍 Looking for resource to delete: ${id}`);

    const resource = await findResource(id);

    if (!resource) {
      console.log(`❌ Resource not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "Resource not found",
      });
    }

    console.log(`✅ Found resource to delete: ${resource.resourceId}`);

    await resource.deleteOne();
    console.log(`🗑️ Resource deleted: ${resource.resourceId}`);

    await clearResourceCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Resource deleted successfully",
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Delete resource error:", error);
    next(error);
  }
};

// ============================================
// GET CATEGORIES
// ============================================
exports.getCategories = async (req, res, next) => {
  try {
    const categories = [
      "Annual Reports",
      "Statements Documents",
      "Books Publications",
      "News Publications",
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
