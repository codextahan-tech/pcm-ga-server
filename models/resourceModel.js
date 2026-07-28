const mongoose = require("mongoose");

const resourceSchema = new mongoose.Schema(
  {
    resourceId: {
      type: String,
      unique: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
    },
    description: {
      type: String,
      required: [true, "Description is required"],
    },
    imageUrl: {
      type: String,
      trim: true,
    },
    category: {
      type: String,
      enum: [
        "Annual Reports",
        "Statements Documents",
        "Books Publications",
        "News Publications",
      ],
      required: [true, "Category is required"],
    },
    pdfFile: {
      driveUrl: {
        type: String,
        trim: true,
      },
      fileName: {
        type: String,
        trim: true,
      },
      fileId: {
        type: String,
        trim: true,
      },
    },
    isDownloadable: {
      type: Boolean,
      default: true,
    },
    downloads: {
      type: Number,
      default: 0,
    },
    views: {
      type: Number,
      default: 0,
    },
    isPublished: {
      type: Boolean,
      default: true,
    },
    uploadedBy: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  },
);

// Auto-generate resourceId (RES-100001, RES-100002, etc.)
resourceSchema.pre("save", async function () {
  if (!this.resourceId) {
    try {
      const lastResource = await this.constructor.findOne(
        {},
        {},
        { sort: { resourceId: -1 } },
      );

      let lastId = 100001;
      if (lastResource && lastResource.resourceId) {
        const numericPart = parseInt(lastResource.resourceId.split("-")[1]);
        if (!isNaN(numericPart)) {
          lastId = numericPart + 1;
        }
      }

      this.resourceId = `RES-${lastId}`;
      console.log(`✅ Generated resourceId: ${this.resourceId}`);
    } catch (error) {
      console.error("❌ Error generating resourceId:", error);
      throw error;
    }
  }
});

module.exports = mongoose.model("Resource", resourceSchema);
