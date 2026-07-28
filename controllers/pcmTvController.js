const PCMTV = require("../models/pcmTvModel");
const cache = require("../config/redis");
const axios = require("axios");
const mongoose = require("mongoose");

// Cache keys
const CACHE_KEYS = {
  ALL: "pcmtv:all",
  BY_ID: (id) => `pcmtv:${id}`,
  VERSION: "pcmtv:version", // ← NEW: Cache version key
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
    console.log(`🔄 PCM TV cache version updated to: ${newVersion}`);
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
// HELPER: Find video by ID or videoId
// ============================================
const findVideo = async (id) => {
  const isValidObjectId = mongoose.Types.ObjectId.isValid(id);

  if (isValidObjectId) {
    const video = await PCMTV.findById(id);
    if (video) return video;
  }

  return await PCMTV.findOne({ videoId: id });
};

// ============================================
// CLEAR ALL PCMTV CACHES
// ============================================
const clearPcmTvCache = async () => {
  try {
    await cache.deletePattern("pcmtv:*");
    await cache.delete("pcmtv:all");
    await updateCacheVersion(); // ← NEW: Update version
    console.log("🗑️ All PCMTV caches cleared + version updated");
  } catch (error) {
    console.error("❌ Error clearing PCMTV cache:", error);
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
// EXTRACT YOUTUBE VIDEO ID
// ============================================
const extractYouTubeId = (url) => {
  if (!url) return null;

  const patterns = [
    /(?:youtube\.com\/watch\?v=)([\w-]{11})/,
    /(?:youtu\.be\/)([\w-]{11})/,
    /(?:youtube\.com\/embed\/)([\w-]{11})/,
    /(?:youtube\.com\/shorts\/)([\w-]{11})/,
    /(?:youtube\.com\/live\/)([\w-]{11})/,
    /(?:youtube\.com\/v\/)([\w-]{11})/,
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match) return match[1];
  }

  if (/^[\w-]{11}$/.test(url)) {
    return url;
  }

  return null;
};

// ============================================
// FETCH VIDEO INFO FROM YOUTUBE
// ============================================
const fetchYouTubeVideoInfo = async (videoId) => {
  try {
    const oEmbedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`;
    const response = await axios.get(oEmbedUrl, { timeout: 5000 });

    return {
      title: response.data.title,
      author: response.data.author_name,
      thumbnail: response.data.thumbnail_url,
    };
  } catch (error) {
    console.log("⚠️ oEmbed failed, trying fallback...");
    return null;
  }
};

// ============================================
// GET ALL VIDEOS
// ============================================
exports.getAllVideos = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";

    if (!forceRefresh) {
      const cachedData = await cache.get(CACHE_KEYS.ALL);
      if (cachedData) {
        console.log(`⚡ Cache HIT! ${cachedData.length} videos from Redis`);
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
    const videos = await PCMTV.find().sort({ createdAt: -1 });

    await cache.set(CACHE_KEYS.ALL, videos, CACHE_DURATION);
    console.log(`💾 ${videos.length} videos cached`);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: videos.length,
      data: videos,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET VIDEO BY ID
// ============================================
exports.getVideoById = async (req, res, next) => {
  try {
    const cacheKey = CACHE_KEYS.BY_ID(req.params.id);
    const cachedData = await cache.get(cacheKey);

    if (cachedData) {
      console.log(`⚡ Video ${req.params.id} from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const video = await findVideo(req.params.id);

    if (!video) {
      return res.status(404).json({
        success: false,
        message: "Video not found",
      });
    }

    video.views += 1;
    await video.save();

    await cache.set(cacheKey, video, CACHE_DURATION);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: video,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// FETCH VIDEO INFO FROM URL (AUTO-FETCH)
// ============================================
exports.fetchVideoInfo = async (req, res, next) => {
  try {
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({
        success: false,
        message: "YouTube URL is required",
      });
    }

    const videoId = extractYouTubeId(url);
    if (!videoId) {
      return res.status(400).json({
        success: false,
        message: "Invalid YouTube URL. Please enter a valid YouTube URL.",
      });
    }

    const info = await fetchYouTubeVideoInfo(videoId);

    if (!info) {
      return res.status(404).json({
        success: false,
        message:
          "Could not fetch video info. Please enter title and description manually.",
        data: {
          videoId,
          embeddedUrl: `https://www.youtube.com/embed/${videoId}`,
          thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        },
      });
    }

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: {
        videoId,
        title: info.title,
        description: "",
        author: info.author,
        thumbnail:
          info.thumbnail ||
          `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
        embeddedUrl: `https://www.youtube.com/embed/${videoId}`,
      },
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Fetch video info error:", error);
    next(error);
  }
};

// ============================================
// CREATE VIDEO
// ============================================
exports.createVideo = async (req, res, next) => {
  try {
    const {
      youtubeUrl,
      videoTitle,
      videoDescription,
      thumbnailUrl,
      embeddedUrl,
      uploadedBy,
      isPublished,
    } = req.body;

    if (!youtubeUrl) {
      return res.status(400).json({
        success: false,
        message: "YouTube URL is required",
      });
    }

    if (!videoTitle) {
      return res.status(400).json({
        success: false,
        message: "Video title is required",
      });
    }

    const videoId = extractYouTubeId(youtubeUrl);
    if (!videoId) {
      return res.status(400).json({
        success: false,
        message: "Invalid YouTube URL",
      });
    }

    const finalEmbeddedUrl =
      embeddedUrl || `https://www.youtube.com/embed/${videoId}`;
    const finalThumbnailUrl =
      thumbnailUrl || `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;

    const video = new PCMTV({
      youtubeUrl,
      videoId,
      videoTitle,
      videoDescription: videoDescription || "",
      thumbnailUrl: finalThumbnailUrl,
      embeddedUrl: finalEmbeddedUrl,
      uploadedBy: uploadedBy || "Admin",
      isPublished: isPublished !== undefined ? isPublished : true,
    });

    await video.save();
    console.log(`✅ Video created: ${video.videoId}`);

    await clearPcmTvCache();

    const version = await getCacheVersion();

    res.status(201).json({
      success: true,
      message: "Video created successfully",
      data: video,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Create video error:", error);
    next(error);
  }
};

// ============================================
// UPDATE VIDEO
// ============================================
exports.updateVideo = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      youtubeUrl,
      videoTitle,
      videoDescription,
      isPublished,
      uploadedBy,
    } = req.body;

    console.log(`🔍 Looking for video: ${id}`);

    const video = await findVideo(id);

    if (!video) {
      console.log(`❌ Video not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "Video not found",
      });
    }

    console.log(`✅ Found video: ${video.videoId}`);

    let newVideoId = video.videoId;
    if (youtubeUrl && youtubeUrl !== video.youtubeUrl) {
      const extractedId = extractYouTubeId(youtubeUrl);
      if (extractedId) {
        newVideoId = extractedId;
      }
    }

    if (youtubeUrl) video.youtubeUrl = youtubeUrl;
    if (videoTitle) video.videoTitle = videoTitle;
    if (videoDescription !== undefined)
      video.videoDescription = videoDescription;
    if (isPublished !== undefined) video.isPublished = isPublished;
    if (uploadedBy) video.uploadedBy = uploadedBy;

    if (newVideoId !== video.videoId) {
      video.videoId = newVideoId;
    }

    await video.save();
    console.log(`✅ Video updated: ${video.videoId}`);

    await clearPcmTvCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Video updated successfully",
      data: video,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Update video error:", error);
    next(error);
  }
};

// ============================================
// DELETE VIDEO
// ============================================
exports.deleteVideo = async (req, res, next) => {
  try {
    const { id } = req.params;

    console.log(`🔍 Looking for video to delete: ${id}`);

    const video = await findVideo(id);

    if (!video) {
      console.log(`❌ Video not found: ${id}`);
      return res.status(404).json({
        success: false,
        message: "Video not found",
      });
    }

    console.log(`✅ Found video to delete: ${video.videoId}`);

    await video.deleteOne();
    console.log(`🗑️ Video deleted: ${video.videoId}`);

    await clearPcmTvCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Video deleted successfully",
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Delete video error:", error);
    next(error);
  }
};
