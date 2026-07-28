const User = require("../models/userModel");

// ============================================
// AUTH MIDDLEWARE - Check if user is logged in
// ============================================
const authMiddleware = async (req, res, next) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "No token provided. Please login.",
      });
    }

    const user = await User.findById(token).populate("staffId");

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid token. Please login again.",
      });
    }

    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: "Account is deactivated. Please contact administrator.",
      });
    }
    req.user = user;
    next();
  } catch (error) {
    console.error("❌ Auth error:", error);
    return res.status(401).json({
      success: false,
      message: "Authentication failed. Please login again.",
    });
  }
};

// ============================================
// PERMISSION MIDDLEWARE - Check specific permission
// ============================================
const requirePermission = (permission) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Please login first.",
        });
      }

      if (req.user.role === "admin") {
        return next();
      }

      if (req.user.permissions && req.user.permissions[permission]) {
        return next();
      }

      return res.status(403).json({
        success: false,
        message: "You don't have permission to access this resource.",
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: "Permission check failed.",
      });
    }
  };
};

// ============================================
// ROLE MIDDLEWARE - Check role
// ============================================
const requireRole = (roles) => {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({
          success: false,
          message: "Please login first.",
        });
      }

      if (roles.includes(req.user.role)) {
        return next();
      }

      return res.status(403).json({
        success: false,
        message: "You don't have the required role to access this resource.",
      });
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: "Role check failed.",
      });
    }
  };
};

module.exports = {
  authMiddleware,
  requirePermission,
  requireRole,
};
