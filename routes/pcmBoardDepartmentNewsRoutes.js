const express = require("express");
const router = express.Router();
const {
  getAllNews,
  getPublishedNews,
  getNewsById,
  downloadPdf,
  viewPdf,
  createNews,
  updateNews,
  deleteNews,
  getCacheVersion, // ← NEW: Import
} = require("../controllers/pcmBoardDepartmentNewsController");

// ============================================
// PROXY ROUTE - Single entry point (HIDES ENDPOINTS)
// ============================================
router.post("/data", async (req, res) => {
  try {
    const { action, id, refresh, data } = req.body;

    let result;

    switch (action) {
      case "getAll":
        result = await getAllNews(req, res);
        break;

      case "getPublished":
        result = await getPublishedNews(req, res);
        break;

      case "getById":
        req.params.id = id;
        result = await getNewsById(req, res);
        break;

      case "download":
        req.params.id = id;
        result = await downloadPdf(req, res);
        break;

      case "view":
        req.params.id = id;
        result = await viewPdf(req, res);
        break;

      case "getVersion": // ← NEW: Handle version request
        result = await getCacheVersion(req, res);
        break;

      case "create":
        req.body = data;
        result = await createNews(req, res);
        break;

      case "update":
        req.params.id = id;
        req.body = data;
        result = await updateNews(req, res);
        break;

      case "delete":
        req.params.id = id;
        result = await deleteNews(req, res);
        break;

      default:
        return res.status(400).json({
          success: false,
          message: "Invalid action",
        });
    }

    if (res.headersSent) return;
    res.json(result);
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
router.get("/", getAllNews);
router.get("/published", getPublishedNews);
router.get("/:id", getNewsById);

// PDF routes
router.get("/:id/download", downloadPdf);
router.get("/:id/view", viewPdf);

// ============================================
// ADMIN ROUTES (Protected)
// ============================================
router.post("/", createNews);
router.put("/:id", updateNews);
router.delete("/:id", deleteNews);

module.exports = router;
