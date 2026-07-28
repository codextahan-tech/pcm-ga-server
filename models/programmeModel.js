const mongoose = require("mongoose");

const programmeSchema = new mongoose.Schema(
  {
    programmeId: {
      type: String,
      unique: true,
      index: true,
    },
    category: {
      type: String,
      enum: [
        "Youth And Women",
        "Mission And Evangelism",
        "Project And Development",
        "Education And Formation",
        "Relief And Emergency Response",
        "Leadership Capacity Building",
        "Church Community Development",
      ],
      required: [true, "Category is required"],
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
    postDate: {
      type: Date,
      default: Date.now,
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
  },
  {
    timestamps: true,
  },
);

// Auto-generate programmeId (PRG-100001, PRG-100002, etc.)
programmeSchema.pre("save", async function () {
  if (!this.programmeId) {
    try {
      const lastProgramme = await this.constructor.findOne(
        {},
        {},
        { sort: { programmeId: -1 } },
      );

      let lastId = 100001;
      if (lastProgramme && lastProgramme.programmeId) {
        const numericPart = parseInt(lastProgramme.programmeId.split("-")[1]);
        if (!isNaN(numericPart)) {
          lastId = numericPart + 1;
        }
      }

      this.programmeId = `PRG-${lastId}`;
      console.log(`✅ Generated programmeId: ${this.programmeId}`);
    } catch (error) {
      console.error("❌ Error generating programmeId:", error);
      throw error;
    }
  }
});

// Index for searching
programmeSchema.index({ title: "text", content: "text" });

module.exports = mongoose.model("Programme", programmeSchema);
