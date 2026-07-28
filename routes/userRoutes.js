const express = require("express");
const router = express.Router();
const {
  getAllUsers,
  getUserById,
  getAvailableStaff,
  createUser,
  updateUser,
  deleteUser,
  loginUser,
  verifyToken,
  logoutUser,
  getUserPermissions,
  updateUserPermissions,
  getCacheVersion, // ← NEW: Import
} = require("../controllers/userController");

// ============================================
// AUTH ROUTES (No proxy needed - keep separate for security)
// ============================================
router.post("/login", loginUser);
router.post("/logout", logoutUser);
router.get("/verify", verifyToken);

// ============================================
// PROXY ROUTE - Single entry point (HIDES ENDPOINTS)
// ============================================
router.post("/data", async (req, res) => {
  try {
    const { action, id, refresh, data, userId } = req.body;

    let result;

    const fakeReq = {
      ...req,
      params: {},
      query: {},
      body: data || {},
      user: req.user || null,
    };

    let capturedResult = null;
    const fakeRes = {
      status: (code) => ({
        json: (data) => {
          capturedResult = { status: code, data };
          return fakeRes;
        },
      }),
      json: (data) => {
        capturedResult = { status: 200, data };
        return fakeRes;
      },
      headersSent: false,
    };

    const actionMap = {
      getAll: getAllUsers,
      getById: getUserById,
      getAvailableStaff: getAvailableStaff,
      getVersion: getCacheVersion, // ← NEW: Handle version request
      create: createUser,
      update: updateUser,
      delete: deleteUser,
      getPermissions: getUserPermissions,
      updatePermissions: updateUserPermissions,
    };

    const controllerFn = actionMap[action];
    if (!controllerFn) {
      return res.status(400).json({
        success: false,
        message: "Invalid action",
      });
    }

    if (action === "getById" || action === "update" || action === "delete") {
      fakeReq.params.id = id;
    }

    if (action === "getPermissions" || action === "updatePermissions") {
      fakeReq.params.id = userId || id;
    }

    await controllerFn(fakeReq, fakeRes, (err) => {
      if (err) {
        capturedResult = {
          status: 500,
          data: { success: false, message: err.message },
        };
      }
    });

    if (res.headersSent) return;

    if (capturedResult) {
      res.status(capturedResult.status || 200).json(capturedResult.data);
    } else {
      res.status(500).json({
        success: false,
        message: "No response from controller",
      });
    }
  } catch (error) {
    console.error("❌ Proxy error:", error);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: "Internal server error",
      });
    }
  }
});

// ============================================
// NEW: Cache version endpoint
// ============================================
router.get("/version", getCacheVersion);

// ============================================
// ORIGINAL ROUTES (Keep for admin dashboard)
// ============================================
router.get("/", getAllUsers);
router.get("/available-staff", getAvailableStaff);
router.get("/:id", getUserById);
router.post("/", createUser);
router.put("/:id", updateUser);
router.delete("/:id", deleteUser);

router.get("/:id/permissions", getUserPermissions);
router.put("/:id/permissions", updateUserPermissions);

module.exports = router;
