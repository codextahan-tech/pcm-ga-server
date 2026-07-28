const express = require("express");
const router = express.Router();
const {
  getAllVideos,
  getVideoById,
  fetchVideoInfo,
  createVideo,
  updateVideo,
  deleteVideo,
  getCacheVersion, // ← NEW: Import
} = require("../controllers/pcmTvController");

// ============================================
// PROXY ROUTE - Single entry point (HIDES ENDPOINTS)
// ============================================
router.post("/data", async (req, res) => {
  try {
    const { action, id, refresh, data } = req.body;

    let result;

    const fakeReq = {
      ...req,
      params: {},
      query: {},
      body: data || {},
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
      getAll: getAllVideos,
      getById: getVideoById,
      fetchInfo: fetchVideoInfo,
      getVersion: getCacheVersion, // ← NEW: Handle version request
      create: createVideo,
      update: updateVideo,
      delete: deleteVideo,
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
router.get("/", getAllVideos);
router.get("/:id", getVideoById);

// ============================================
// ADMIN ROUTES (Protected)
// ============================================
router.post("/fetch-info", fetchVideoInfo);
router.post("/", createVideo);
router.put("/:id", updateVideo);
router.delete("/:id", deleteVideo);

module.exports = router;
