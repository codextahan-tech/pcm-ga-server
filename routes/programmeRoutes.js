const express = require("express");
const router = express.Router();
const {
  getAllProgrammes,
  getPublishedProgrammes,
  getRecentProgrammes,
  getProgrammeById,
  getProgrammesByCategory,
  createProgramme,
  updateProgramme,
  deleteProgramme,
  getCategories,
  getCacheVersion, // ← NEW: Import
} = require("../controllers/programmeController");

// ============================================
// PROXY ROUTE - Single entry point (HIDES ENDPOINTS)
// ============================================
router.post("/data", async (req, res) => {
  try {
    const { action, category, id, limit, refresh, data } = req.body;

    let result;

    switch (action) {
      case "getAll":
        result = await getAllProgrammes(req, res);
        break;

      case "getPublished":
        result = await getPublishedProgrammes(req, res);
        break;

      case "getById":
        req.params.id = id;
        result = await getProgrammeById(req, res);
        break;

      case "getByCategory":
        req.params.category = category;
        result = await getProgrammesByCategory(req, res);
        break;

      case "getCategories":
        result = await getCategories(req, res);
        break;

      case "getRecent":
        req.query.limit = limit || 5;
        result = await getRecentProgrammes(req, res);
        break;

      case "getVersion": // ← NEW: Handle version request
        result = await getCacheVersion(req, res);
        break;

      case "create":
        req.body = data;
        result = await createProgramme(req, res);
        break;

      case "update":
        req.params.id = id;
        req.body = data;
        result = await updateProgramme(req, res);
        break;

      case "delete":
        req.params.id = id;
        result = await deleteProgramme(req, res);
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
// ORIGINAL ROUTES
// ============================================
router.get("/", getAllProgrammes);
router.get("/published", getPublishedProgrammes);
router.get("/recent", getRecentProgrammes);
router.get("/categories", getCategories);
router.get("/category/:category", getProgrammesByCategory);
router.get("/:id", getProgrammeById);

router.post("/", createProgramme);
router.put("/:id", updateProgramme);
router.delete("/:id", deleteProgramme);

module.exports = router;
