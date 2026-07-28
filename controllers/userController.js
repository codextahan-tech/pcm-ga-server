const User = require("../models/userModel");
const Staff = require("../models/staffModel");
const cache = require("../config/redis");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "presbyteriangachurchjwts1993";

const USER_CACHE_KEYS = {
  ALL_USERS: "users:all",
  USER_BY_ID: (id) => `user:${id}`,
  AVAILABLE_STAFF: "users:available-staff",
  VERSION: "users:version", // ← NEW: Cache version key
};

// ============================================
// HELPER: Update cache version
// ============================================
const updateCacheVersion = async () => {
  try {
    const newVersion = Date.now().toString();
    await cache.set(USER_CACHE_KEYS.VERSION, newVersion, 3600);
    console.log(`🔄 Users cache version updated to: ${newVersion}`);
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
    const version = await cache.get(USER_CACHE_KEYS.VERSION);
    return version || Date.now().toString();
  } catch (error) {
    console.error("❌ Error getting cache version:", error);
    return Date.now().toString();
  }
};

// ============================================
// CLEAR ALL USER CACHES
// ============================================
const clearUserCache = async () => {
  try {
    await cache.deletePattern("users:*");
    await cache.deletePattern("user:*");
    await cache.delete(USER_CACHE_KEYS.ALL_USERS);
    await cache.delete(USER_CACHE_KEYS.AVAILABLE_STAFF);
    await updateCacheVersion(); // ← NEW: Update version
    console.log("🗑️ All user caches cleared + version updated");
  } catch (error) {
    console.error("❌ Error clearing user cache:", error);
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
// GET ALL USERS (WITH CACHE)
// ============================================
exports.getAllUsers = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";

    if (!forceRefresh) {
      const cachedData = await cache.get(USER_CACHE_KEYS.ALL_USERS);
      if (cachedData) {
        console.log(`⚡ Cache HIT! ${cachedData.length} users from Redis`);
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

    const users = await User.find()
      .populate(
        "staffId",
        "name sId category position image contactNumber1 address",
      )
      .sort({ createdAt: -1 });

    await cache.set(USER_CACHE_KEYS.ALL_USERS, users, 300);
    console.log(`💾 ${users.length} users cached`);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: users.length,
      data: users,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET USER BY ID
// ============================================
exports.getUserById = async (req, res, next) => {
  try {
    const cacheKey = USER_CACHE_KEYS.USER_BY_ID(req.params.id);
    const cachedData = await cache.get(cacheKey);

    if (cachedData) {
      console.log(`⚡ User ${req.params.id} from Redis`);
      const version = await getCacheVersion();
      return res.status(200).json({
        success: true,
        fromCache: true,
        data: cachedData,
        version: version, // ← NEW: Include version
      });
    }

    const user = await User.findById(req.params.id).populate(
      "staffId",
      "name sId category position image contactNumber1 address",
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    await cache.set(cacheKey, user, 300);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: user,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// GET AVAILABLE STAFF (No user account yet)
// ============================================
exports.getAvailableStaff = async (req, res, next) => {
  try {
    const forceRefresh = req.query.refresh === "true";

    if (!forceRefresh) {
      const cachedData = await cache.get(USER_CACHE_KEYS.AVAILABLE_STAFF);
      if (cachedData) {
        console.log(
          `⚡ Cache HIT! ${cachedData.length} available staff from Redis`,
        );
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

    const existingUserStaffIds = await User.distinct("staffId");
    const availableStaff = await Staff.find({
      _id: { $nin: existingUserStaffIds },
    }).sort({ name: 1 });

    await cache.set(USER_CACHE_KEYS.AVAILABLE_STAFF, availableStaff, 300);
    console.log(`💾 ${availableStaff.length} available staff cached`);

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      count: availableStaff.length,
      data: availableStaff,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// CREATE USER FROM STAFF
// ============================================
exports.createUser = async (req, res, next) => {
  try {
    const { staffId, username, email, password, role, permissions, isActive } =
      req.body;

    if (!staffId) {
      return res.status(400).json({
        success: false,
        message: "Please select a staff member",
      });
    }

    if (!username) {
      return res.status(400).json({
        success: false,
        message: "Username is required",
      });
    }

    if (!password) {
      return res.status(400).json({
        success: false,
        message: "Password is required",
      });
    }

    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 6 characters",
      });
    }

    const staff = await Staff.findById(staffId);
    if (!staff) {
      return res.status(404).json({
        success: false,
        message: "Staff member not found",
      });
    }

    const existingUser = await User.findOne({ staffId });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: `Staff member ${staff.name} already has a user account`,
      });
    }

    const usernameExists = await User.findOne({
      username: username.toLowerCase().trim(),
    });
    if (usernameExists) {
      return res.status(400).json({
        success: false,
        message: `Username "${username}" is already taken`,
      });
    }

    const hasPermissions = permissions && Object.keys(permissions).length > 0;

    const defaultPermissions = {
      dashboard: true,
      users: false,
      events: false,
      members: false,
      pcmSynodeNews: false,
      pcmBoardNews: false,
      pcmGaNews: false,
      resources: false,
      staffs: false,
      programmes: false,
      pcmTv: false,
    };

    const userData = {
      staffId: staff._id,
      staffSId: staff.sId,
      username: username.toLowerCase().trim(),
      email: email || "",
      password: password,
      role: role || "viewer",
      isActive: isActive !== undefined ? isActive : true,
      permissions: hasPermissions ? permissions : defaultPermissions,
      createdBy: req.user ? req.user._id : null,
    };

    const user = new User(userData);
    await user.save();

    await clearUserCache();

    const populatedUser = await User.findById(user._id).populate(
      "staffId",
      "name sId category position image contactNumber1 address",
    );

    const version = await getCacheVersion();

    res.status(201).json({
      success: true,
      message: "User created successfully",
      data: populatedUser,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    console.error("❌ Create user error:", error);

    if (error.name === "ValidationError") {
      const errors = {};
      Object.keys(error.errors).forEach((key) => {
        errors[key] = error.errors[key].message;
      });
      return res.status(400).json({
        success: false,
        message: "Validation error",
        errors: errors,
      });
    }

    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      return res.status(400).json({
        success: false,
        message: `Duplicate value for ${field}. Please use a unique value.`,
      });
    }

    next(error);
  }
};

// ============================================
// UPDATE USER
// ============================================
exports.updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { username, email, role, permissions, isActive, password } = req.body;

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    if (username && username !== user.username) {
      const usernameExists = await User.findOne({
        username: username.toLowerCase().trim(),
      });
      if (usernameExists) {
        return res.status(400).json({
          success: false,
          message: "Username already taken",
        });
      }
      user.username = username.toLowerCase().trim();
    }

    if (email !== undefined) user.email = email;
    if (role) user.role = role;
    if (isActive !== undefined) user.isActive = isActive;
    if (permissions) {
      user.permissions = {
        ...user.permissions,
        ...permissions,
      };
    }

    if (password) {
      if (password.length < 6) {
        return res.status(400).json({
          success: false,
          message: "Password must be at least 6 characters",
        });
      }
      const salt = await bcrypt.genSalt(10);
      user.password = await bcrypt.hash(password, salt);
    }

    await user.save();

    await clearUserCache();

    const updatedUser = await User.findById(user._id).populate(
      "staffId",
      "name sId category position image",
    );

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "User updated successfully",
      data: updatedUser,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// DELETE USER
// ============================================
exports.deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    await user.deleteOne();

    await clearUserCache();

    await cache.delete(USER_CACHE_KEYS.USER_BY_ID(id));

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "User deleted successfully",
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// LOGIN USER
// ============================================
exports.loginUser = async (req, res, next) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({
        success: false,
        message: "Username and password are required",
      });
    }

    const user = await User.findOne({
      username: username.toLowerCase().trim(),
    }).populate(
      "staffId",
      "name sId category position image contactNumber1 address",
    );

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: "Account is deactivated",
      });
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: "Invalid credentials",
      });
    }

    user.lastLogin = new Date();
    await user.save();

    const token = jwt.sign(
      {
        userId: user._id.toString(),
        username: user.username,
        role: user.role,
        permissions: user.permissions,
      },
      JWT_SECRET,
      { expiresIn: "7d" },
    );

    const userData = user.toJSON();

    res.status(200).json({
      success: true,
      message: "Login successful",
      data: {
        ...userData,
        token: token,
      },
    });
  } catch (error) {
    console.error("❌ Login error:", error);
    next(error);
  }
};

// ============================================
// VERIFY TOKEN
// ============================================
exports.verifyToken = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "No token provided",
      });
    }

    const token = authHeader.split(" ")[1];

    try {
      const decoded = jwt.verify(token, JWT_SECRET);

      const user = await User.findById(decoded.userId).populate(
        "staffId",
        "name sId category position image contactNumber1 address",
      );

      if (!user) {
        return res.status(401).json({
          success: false,
          message: "User not found",
        });
      }

      if (!user.isActive) {
        return res.status(401).json({
          success: false,
          message: "Account is deactivated",
        });
      }

      const userData = user.toJSON();

      res.status(200).json({
        success: true,
        data: {
          ...userData,
          token: token,
        },
      });
    } catch (jwtError) {
      if (jwtError.name === "JsonWebTokenError") {
        return res.status(401).json({
          success: false,
          message: "Invalid token",
        });
      }
      if (jwtError.name === "TokenExpiredError") {
        return res.status(401).json({
          success: false,
          message: "Token expired. Please login again.",
        });
      }
      throw jwtError;
    }
  } catch (error) {
    console.error("❌ Verify token error:", error);
    next(error);
  }
};

// ============================================
// LOGOUT USER
// ============================================
exports.logoutUser = async (req, res) => {
  res.status(200).json({
    success: true,
    message: "Logged out successfully",
  });
};

// ============================================
// GET USER PERMISSIONS
// ============================================
exports.getUserPermissions = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      data: {
        role: user.role,
        permissions: user.permissions,
      },
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};

// ============================================
// UPDATE USER PERMISSIONS
// ============================================
exports.updateUserPermissions = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { permissions } = req.body;

    if (!permissions) {
      return res.status(400).json({
        success: false,
        message: "Permissions are required",
      });
    }

    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    user.permissions = {
      ...user.permissions,
      ...permissions,
    };

    await user.save();

    await clearUserCache();

    const version = await getCacheVersion();

    res.status(200).json({
      success: true,
      message: "Permissions updated successfully",
      data: user.permissions,
      version: version, // ← NEW: Include version
    });
  } catch (error) {
    next(error);
  }
};
