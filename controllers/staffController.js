const Staff = require("../models/staffModel");
const cloudinary = require("cloudinary").v2;
const { uploadToCloudinary } = require("../config/cloudinary");
const cache = require("../config/redis");
const { validPositions } = require("../utils/constants");

const CACHE_KEYS = {
  ALL: "staff:all",
  BY_ID: (id) => `staff:${id}`,
  BY_CATEGORY: (category) => `staff:category:${category}`,
  VERSION: "staff:version", // ← NEW: Cache version key
};

// ============================================
// HELPER: Update cache version
// ============================================
const updateCacheVersion = async () => {
  try {
    const newVersion = Date.now().toString();
    await cache.set(CACHE_KEYS.VERSION, newVersion, 3600);
    console.log(`🔄 Staff cache version updated to: ${newVersion}`);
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
// CLEAR ALL STAFF CACHES
// ============================================
const clearStaffCache = async () => {
  try {
    await cache.deletePattern("staff:*");
    await cache.delete("staff:all");
    await updateCacheVersion(); // ← NEW: Update version
    console.log("🗑️ All staff caches cleared + version updated");
  } catch (error) {
    console.error("❌ Error clearing staff cache:", error);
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
// GET ALL STAFF
// ============================================
exports.getAllStaff = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";

    if (!forceRefresh) {
      const cachedData = await cache.get(CACHE_KEYS.ALL);
      if (cachedData) {
        console.log("⚡ Cache HIT! Returning staff from Redis (FAST!)");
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
    const staff = await Staff.find().sort({ sId: 1 });

    await cache.set(CACHE_KEYS.ALL, staff);
    console.log(`💾 ${staff.length} staff members cached`);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      fromCache: false,
      count: staff.length,
      data: staff,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET STAFF BY ID
// ============================================
exports.getStaffById = async (req, res, next) => {
  try {
    const cacheKey = CACHE_KEYS.BY_ID(req.params.id);
    const cachedData = await cache.get(cacheKey);

    if (cachedData) {
      console.log(`⚡ Cache HIT! ${req.params.id} from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const staff = await Staff.findOne({ sId: req.params.id });
    if (!staff) {
      return res.status(404).json({
        success: false,
        message: "Staff not found",
      });
    }

    await cache.set(cacheKey, staff);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      fromCache: false,
      data: staff,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET STAFF BY CATEGORY
// ============================================
exports.getStaffByCategory = async (req, res, next) => {
  try {
    const { category } = req.params;

    if (!["GA", "AMB"].includes(category)) {
      return res.status(400).json({
        success: false,
        message: "Invalid category. Must be GA or AMB",
      });
    }

    const cacheKey = CACHE_KEYS.BY_CATEGORY(category);
    const cachedData = await cache.get(cacheKey);

    if (cachedData) {
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        count: cachedData.length,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const staff = await Staff.find({ category }).sort({ sId: 1 });

    await cache.set(cacheKey, staff);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      fromCache: false,
      count: staff.length,
      data: staff,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// CREATE STAFF
// ============================================
exports.createStaff = async (req, res, next) => {
  let uploadedImage = null;

  try {
    const {
      category,
      position,
      name,
      startedDay,
      contactNumber1,
      contactNumber2,
      address,
    } = req.body;

    if (
      !category ||
      !position ||
      !name ||
      !startedDay ||
      !contactNumber1 ||
      !address
    ) {
      return res.status(400).json({
        success: false,
        message: "All required fields must be filled",
        required: [
          "category",
          "position",
          "name",
          "startedDay",
          "contactNumber1",
          "address",
        ],
      });
    }

    if (
      !validPositions[category] ||
      !validPositions[category].includes(position)
    ) {
      return res.status(400).json({
        success: false,
        message: `Invalid position for category ${category}`,
        validPositions: validPositions[category],
      });
    }

    let imageData = {};

    if (req.file) {
      try {
        const result = await uploadToCloudinary(
          req.file.buffer,
          "staff_images",
        );

        uploadedImage = {
          public_id: result.public_id,
          url: result.secure_url,
        };

        imageData = uploadedImage;
      } catch (uploadError) {
        return res.status(500).json({
          success: false,
          message: "Failed to upload image to Cloudinary",
          error: uploadError.message,
        });
      }
    }

    try {
      const staff = new Staff({
        category,
        position,
        name,
        startedDay: new Date(startedDay),
        contactNumber1,
        contactNumber2: contactNumber2 || "",
        address,
        image: imageData,
      });

      await staff.save();

      await clearStaffCache();

      const version = await getCacheVersion();

      res.status(201).json({
        success: true,
        message: "Staff created successfully",
        data: staff,
        version: version, // ← NEW: Include version
      });
    } catch (dbError) {
      if (uploadedImage && uploadedImage.public_id) {
        try {
          await cloudinary.uploader.destroy(uploadedImage.public_id);
        } catch (deleteError) {}
      }
      throw dbError;
    }
  } catch (error) {
    next(error);
  }
};

// ============================================
// UPDATE STAFF
// ============================================
exports.updateStaff = async (req, res, next) => {
  let uploadedImage = null;
  let oldImagePublicId = null;

  try {
    const staff = await Staff.findOne({ sId: req.params.id });
    if (!staff) {
      return res.status(404).json({
        success: false,
        message: "Staff not found",
      });
    }

    const {
      category,
      position,
      name,
      startedDay,
      contactNumber1,
      contactNumber2,
      address,
    } = req.body;

    if (category && position) {
      if (
        !validPositions[category] ||
        !validPositions[category].includes(position)
      ) {
        return res.status(400).json({
          success: false,
          message: `Invalid position for category ${category}`,
        });
      }
    }

    let imageData = staff.image;

    if (req.file) {
      try {
        const result = await uploadToCloudinary(
          req.file.buffer,
          "staff_images",
        );

        uploadedImage = {
          public_id: result.public_id,
          url: result.secure_url,
        };

        if (staff.image && staff.image.public_id) {
          oldImagePublicId = staff.image.public_id;
        }

        imageData = uploadedImage;
      } catch (uploadError) {
        return res.status(500).json({
          success: false,
          message: "Failed to upload image to Cloudinary",
          error: uploadError.message,
        });
      }
    }

    try {
      const updatedStaff = await Staff.findOneAndUpdate(
        { sId: req.params.id },
        {
          category: category || staff.category,
          position: position || staff.position,
          name: name || staff.name,
          startedDay: startedDay || staff.startedDay,
          contactNumber1: contactNumber1 || staff.contactNumber1,
          contactNumber2: contactNumber2 || staff.contactNumber2,
          address: address || staff.address,
          image: imageData,
        },
        { new: true, runValidators: true },
      );

      if (oldImagePublicId) {
        try {
          await cloudinary.uploader.destroy(oldImagePublicId);
        } catch (deleteError) {
          console.error("⚠️ Failed to delete old image:", deleteError.message);
        }
      }

      await clearStaffCache();

      const version = await getCacheVersion();

      res.status(200).json({
        success: true,
        data: updatedStaff,
        version: version, // ← NEW: Include version
      });
    } catch (dbError) {
      if (uploadedImage && uploadedImage.public_id) {
        try {
          await cloudinary.uploader.destroy(uploadedImage.public_id);
        } catch (deleteError) {
          console.error(
            "❌ Failed to delete image during rollback:",
            deleteError.message,
          );
        }
      }
      throw dbError;
    }
  } catch (error) {
    console.error("❌ Update staff error:", error);
    next(error);
  }
};

// ============================================
// DELETE STAFF
// ============================================
exports.deleteStaff = async (req, res, next) => {
  try {
    const staff = await Staff.findOne({ sId: req.params.id });
    if (!staff) {
      return res.status(404).json({
        success: false,
        message: "Staff not found",
      });
    }

    if (staff.image && staff.image.public_id) {
      try {
        await cloudinary.uploader.destroy(staff.image.public_id);
      } catch (error) {
        console.error(
          "❌ Failed to delete image from Cloudinary:",
          error.message,
        );
      }
    }

    await staff.deleteOne();

    await clearStaffCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Staff deleted successfully",
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};
