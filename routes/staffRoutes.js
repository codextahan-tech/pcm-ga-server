const express = require("express");
const router = express.Router();
const {
  getAllStaff,
  getStaffById,
  createStaff,
  updateStaff,
  deleteStaff,
  getStaffByCategory,
  getCacheVersion, // ← NEW: Import
} = require("../controllers/staffController");
const { uploadSingle, handleUploadError } = require("../middleware/upload");
const {
  validateStaffData,
  validateStaffId,
} = require("../middleware/validation");

// ============================================
// PROXY ROUTE - Single entry point (HIDES ENDPOINTS)
// ============================================
router.post("/data", async (req, res) => {
  try {
    const { action, id, category, refresh, data } = req.body;

    let result;

    const fakeReq = {
      ...req,
      params: {},
      query: {},
      body: data || {},
      file: req.file || null,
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
      getAll: getAllStaff,
      getById: getStaffById,
      getByCategory: getStaffByCategory,
      getVersion: getCacheVersion, // ← NEW: Handle version request
      create: createStaff,
      update: updateStaff,
      delete: deleteStaff,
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

    if (action === "getByCategory") {
      fakeReq.params.category = category;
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
router.get("/", getAllStaff);
router.get("/category/:category", getStaffByCategory);
router.get("/:id", validateStaffId, getStaffById);

router.post(
  "/",
  uploadSingle,
  handleUploadError,
  validateStaffData,
  createStaff,
);

router.put(
  "/:id",
  validateStaffId,
  uploadSingle,
  handleUploadError,
  validateStaffData,
  updateStaff,
);

router.delete("/:id", validateStaffId, deleteStaff);

module.exports = router;
