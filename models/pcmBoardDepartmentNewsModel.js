const mongoose = require("mongoose");

const pcmBoardDepartmentNewsSchema = new mongoose.Schema(
  {
    newsId: {
      type: String,
      unique: true,
      index: true,
    },
    title: {
      type: String,
      required: [true, "Title is required"],
      trim: true,
    },
    content: {
      type: String,
      required: [true, "Content is required"],
    },
    imageUrl: {
      type: String,
      trim: true,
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
    author: {
      type: String,
      trim: true,
    },
    isPublished: {
      type: Boolean,
      default: true,
    },
    views: {
      type: Number,
      default: 0,
    },
    downloads: {
      type: Number,
      default: 0,
    },
    publishedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

// Auto-generate newsId (BRD-100001, BRD-100002, etc.)
pcmBoardDepartmentNewsSchema.pre("save", async function () {
  if (!this.newsId) {
    try {
      const lastNews = await this.constructor.findOne(
        {},
        {},
        { sort: { newsId: -1 } },
      );

      let lastId = 100001;
      if (lastNews && lastNews.newsId) {
        const numericPart = parseInt(lastNews.newsId.split("-")[1]);
        if (!isNaN(numericPart)) {
          lastId = numericPart + 1;
        }
      }

      this.newsId = `BRD-${lastId}`;
      console.log(`✅ Generated newsId: ${this.newsId}`);
    } catch (error) {
      console.error("❌ Error generating newsId:", error);
      throw error;
    }
  }
});

module.exports = mongoose.model(
  "PCMBoardDepartmentNews",
  pcmBoardDepartmentNewsSchema,
);
