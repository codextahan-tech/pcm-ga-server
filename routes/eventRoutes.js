const express = require("express");
const router = express.Router();
const {
  getAllEvents,
  getPastEvents,
  getFutureEvents,
  getOngoingEvents,
  getEventById,
  createEvent,
  updateEvent,
  deleteEvent,
  getEventStats,
  getCacheVersion, // ← NEW: Import
} = require("../controllers/eventController");
const { uploadSingle, handleUploadError } = require("../middleware/upload");

// ============================================
// PROXY ROUTE - Single entry point (HIDES ENDPOINTS)
// ============================================
router.post("/data", async (req, res) => {
  try {
    const { action, id, refresh, data } = req.body;

    let result;

    // Create a fake request object
    const fakeReq = {
      ...req,
      params: {},
      query: {},
      body: data || {},
      file: req.file || null,
    };

    // Create a fake response to capture result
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

    // Map actions to controller functions
    const actionMap = {
      getAll: getAllEvents,
      getPast: getPastEvents,
      getFuture: getFutureEvents,
      getOngoing: getOngoingEvents,
      getStats: getEventStats,
      getById: getEventById,
      getVersion: getCacheVersion, // ← NEW: Handle version request
      create: createEvent,
      update: updateEvent,
      delete: deleteEvent,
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
// PUBLIC ROUTES
// ============================================
router.get("/", getAllEvents);
router.get("/past", getPastEvents);
router.get("/future", getFutureEvents);
router.get("/ongoing", getOngoingEvents);
router.get("/stats", getEventStats);
router.get("/:id", getEventById);

// ============================================
// ADMIN ROUTES (Protected)
// ============================================
router.post("/", uploadSingle, handleUploadError, createEvent);
router.put("/:id", uploadSingle, handleUploadError, updateEvent);
router.delete("/:id", deleteEvent);

module.exports = router;
