const express = require("express");
const router = express.Router();
const {
  getAllResources,
  getResourceById,
  getResourcesByCategory,
  downloadResource,
  viewResource,
  createResource,
  updateResource,
  deleteResource,
  getCategories,
  getCacheVersion, // ← NEW: Import
} = require("../controllers/resourceController");

// ============================================
// PROXY ROUTE - Single entry point (HIDES ENDPOINTS)
// ============================================
router.post("/data", async (req, res) => {
  try {
    const { action, id, category, refresh, data } = req.body;

    let result;

    switch (action) {
      case "getAll":
        result = await getAllResources(req, res);
        break;

      case "getById":
        req.params.id = id;
        result = await getResourceById(req, res);
        break;

      case "getByCategory":
        req.params.category = category;
        result = await getResourcesByCategory(req, res);
        break;

      case "getCategories":
        result = await getCategories(req, res);
        break;

      case "download":
        req.params.id = id;
        result = await downloadResource(req, res);
        break;

      case "view":
        req.params.id = id;
        result = await viewResource(req, res);
        break;

      case "getVersion": // ← NEW: Handle version request
        result = await getCacheVersion(req, res);
        break;

      case "create":
        req.body = data;
        result = await createResource(req, res);
        break;

      case "update":
        req.params.id = id;
        req.body = data;
        result = await updateResource(req, res);
        break;

      case "delete":
        req.params.id = id;
        result = await deleteResource(req, res);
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
// IMPORTANT: Order matters! Put specific routes BEFORE generic ones
// ============================================

// Public routes - Specific routes first
router.get("/categories", getCategories);
router.get("/category/:category", getResourcesByCategory);

// PDF routes - Specific
router.get("/:id/download", downloadResource);
router.get("/:id/view", viewResource);

// Generic routes - MUST come AFTER specific ones
router.get("/", getAllResources);
router.get("/:id", getResourceById);

// Admin routes
router.post("/", createResource);
router.put("/:id", updateResource);
router.delete("/:id", deleteResource);

module.exports = router;
