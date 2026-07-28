const PCMBoardDepartmentNews = require("../models/pcmBoardDepartmentNewsModel");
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
  ALL: "pcmBoardDepartmentNews:all",
  BY_ID: (id) => `pcmBoardDepartmentNews:${id}`,
  PUBLISHED: "pcmBoardDepartmentNews:published",
  VERSION: "pcmBoardDepartmentNews:version", // ← NEW: Cache version key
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
    console.log(
      `🔄 Board Department News cache version updated to: ${newVersion}`,
    );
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
// HELPER: Find news by ID or newsId
// ============================================
const findNews = async (id) => {
  const isValidObjectId = mongoose.Types.ObjectId.isValid(id);

  if (isValidObjectId) {
    const news = await PCMBoardDepartmentNews.findById(id);
    if (news) return news;
  }

  return await PCMBoardDepartmentNews.findOne({ newsId: id });
};

// ============================================
// CLEAR ALL NEWS CACHES
// ============================================
const clearNewsCache = async () => {
  try {
    await cache.deletePattern("pcmBoardDepartmentNews:*");
    await cache.delete("pcmBoardDepartmentNews:all");
    await cache.delete("pcmBoardDepartmentNews:published");
    await updateCacheVersion(); // ← NEW: Update version
    console.log(
      "🗑️ All PCM Board Department News caches cleared + version updated",
    );
  } catch (error) {
    console.error("❌ Error clearing news cache:", error);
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
// GET ALL NEWS
// ============================================
exports.getAllNews = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";

    if (!forceRefresh) {
      const cachedData = await cache.get(CACHE_KEYS.ALL);
      if (cachedData) {
        console.log(`⚡ Cache HIT! ${cachedData.length} news from Redis`);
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
    const news = await PCMBoardDepartmentNews.find().sort({ createdAt: -1 });

    await cache.set(CACHE_KEYS.ALL, news, CACHE_DURATION);
    console.log(`💾 ${news.length} news cached`);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: news.length,
      data: news,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET PUBLISHED NEWS
// ============================================
exports.getPublishedNews = async (req, res, next) => {
  try {
    const cachedData = await cache.get(CACHE_KEYS.PUBLISHED);
    if (cachedData) {
      console.log(`⚡ Published news from Redis (${cachedData.length})`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        count: cachedData.length,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const news = await PCMBoardDepartmentNews.find({ isPublished: true })
      .sort({ createdAt: -1 })
      .limit(10);

    await cache.set(CACHE_KEYS.PUBLISHED, news, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: news.length,
      data: news,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET NEWS BY ID
// ============================================
exports.getNewsById = async (req, res, next) => {
  try {
    const cacheKey = CACHE_KEYS.BY_ID(req.params.id);
    const cachedData = await cache.get(cacheKey);

    if (cachedData) {
      console.log(`⚡ News ${req.params.id} from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const news = await findNews(req.params.id);

    if (!news) {
      return res.status(404).json({
        success: false,
        message: "News not found",
      });
    }

    // Increment views
    news.views += 1;
    await news.save();

    await cache.set(cacheKey, news, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: news,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// DOWNLOAD PDF FROM GOOGLE DRIVE
// ============================================
exports.downloadPdf = async (req, res, next) => {
  try {
    const { id } = req.params;

    const news = await findNews(id);

    if (!news) {
      return res.status(404).json({
        success: false,
        message: "News not found",
      });
    }

    if (!news.pdfFile || !news.pdfFile.driveUrl) {
      return res.status(404).json({
        success: false,
        message: "PDF file not found for this news",
      });
    }

    // Increment download count
    news.downloads += 1;
    await news.save();

    // Get file ID from URL
    const fileId = extractFileId(news.pdfFile.driveUrl);
    let downloadUrl = news.pdfFile.driveUrl;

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
        driveUrl: news.pdfFile.driveUrl,
        downloadUrl: downloadUrl,
        fileName: news.pdfFile.fileName || "document.pdf",
        fileId: fileId,
        downloads: news.downloads,
      },
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Download PDF error:", error);
    next(error);
  }
};

// ============================================
// VIEW PDF (Redirect to Google Drive View)
// ============================================
exports.viewPdf = async (req, res, next) => {
  try {
    const { id } = req.params;

    const news = await findNews(id);

    if (!news) {
      return res.status(404).json({
        success: false,
        message: "News not found",
      });
    }

    if (!news.pdfFile || !news.pdfFile.driveUrl) {
      return res.status(404).json({
        success: false,
        message: "PDF file not found for this news",
      });
    }

    // Increment views
    news.views += 1;
    await news.save();

    const fileId = extractFileId(news.pdfFile.driveUrl);
    let viewUrl = news.pdfFile.driveUrl;

    if (fileId) {
      viewUrl = getViewLink(fileId);
    }

    res.redirect(viewUrl);
  } catch (error) {
    console.error("❌ View PDF error:", error);
    next(error);
  }
};

// ============================================
// CREATE NEWS
// ============================================
exports.createNews = async (req, res, next) => {
  try {
    const {
      title,
      content,
      imageUrl,
      author,
      isPublished,
      publishedAt,
      driveUrl,
    } = req.body;

    if (!title || !content) {
      return res.status(400).json({
        success: false,
        message: "Title and content are required",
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

    const news = new PCMBoardDepartmentNews({
      title,
      content,
      imageUrl: imageUrl || "",
      pdfFile: pdfData,
      author: author || "Admin",
      isPublished: isPublished !== undefined ? isPublished : true,
      publishedAt: publishedAt || new Date(),
    });

    await news.save();
    console.log(`✅ News created: ${news.newsId}`);

    await clearNewsCache();

    const version = await getCacheVersion();

    res.status(201).json({
      success: true,
      message: "News created successfully",
      data: news,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Create news error:", error);
    next(error);
  }
};

// ============================================
// UPDATE NEWS
// ============================================
exports.updateNews = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      title,
      content,
      imageUrl,
      author,
      isPublished,
      publishedAt,
      driveUrl,
    } = req.body;

    console.log(`🔍 Looking for news: ${id}`);

    const news = await findNews(id);

    if (!news) {
      console.log(`❌ News not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "News not found",
      });
    }

    console.log(`✅ Found news: ${news.newsId}`);

    if (title) news.title = title;
    if (content) news.content = content;
    if (imageUrl !== undefined) news.imageUrl = imageUrl;
    if (author) news.author = author;
    if (isPublished !== undefined) news.isPublished = isPublished;
    if (publishedAt) news.publishedAt = publishedAt;

    if (driveUrl) {
      const fileId = extractFileId(driveUrl);
      const fileName = getFileNameFromUrl(driveUrl);

      news.pdfFile = {
        driveUrl: driveUrl,
        fileName: fileName,
        fileId: fileId || null,
      };
    }

    await news.save();
    console.log(`✅ News updated: ${news.newsId}`);

    await clearNewsCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "News updated successfully",
      data: news,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Update news error:", error);
    next(error);
  }
};

// ============================================
// DELETE NEWS
// ============================================
exports.deleteNews = async (req, res, next) => {
  try {
    const { id } = req.params;

    console.log(`🔍 Looking for news to delete: ${id}`);

    const news = await findNews(id);

    if (!news) {
      console.log(`❌ News not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "News not found",
      });
    }

    console.log(`✅ Found news to delete: ${news.newsId}`);

    await news.deleteOne();
    console.log(`🗑️ News deleted: ${news.newsId}`);

    await clearNewsCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "News deleted successfully",
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Delete news error:", error);
    next(error);
  }
};
