const mongoose = require("mongoose");

const pcmTvSchema = new mongoose.Schema(
  {
    videoId: {
      type: String,
      unique: true,
      index: true,
    },
    youtubeUrl: {
      type: String,
      required: [true, "YouTube URL is required"],
      trim: true,
    },
    videoTitle: {
      type: String,
      required: [true, "Video title is required"],
      trim: true,
    },
    videoDescription: {
      type: String,
      trim: true,
    },
    thumbnailUrl: {
      type: String,
    },
    embeddedUrl: {
      type: String,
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
    publishedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  },
);

// Auto-generate videoId (PCMTV-100001, PCMTV-100002, etc.)
pcmTvSchema.pre("save", async function () {
  if (!this.videoId) {
    try {
      const lastVideo = await this.constructor.findOne(
        {},
        {},
        { sort: { videoId: -1 } },
      );

      let lastId = 100001;
      if (lastVideo && lastVideo.videoId) {
        const numericPart = parseInt(lastVideo.videoId.split("-")[1]);
        if (!isNaN(numericPart)) {
          lastId = numericPart + 1;
        }
      }

      this.videoId = `PCMTV-${lastId}`;
      console.log(`✅ Generated videoId: ${this.videoId}`);
    } catch (error) {
      console.error("❌ Error generating videoId:", error);
      throw error;
    }
  }
});

module.exports = mongoose.model("PCMTV", pcmTvSchema);
