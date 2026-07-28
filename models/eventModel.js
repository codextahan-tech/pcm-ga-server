const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema(
  {
    eventId: {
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
    dateFrom: {
      type: Date,
      required: [true, "Start date is required"],
    },
    dateTo: {
      type: Date,
      required: [true, "End date is required"],
    },
    location: {
      type: String,
      required: [true, "Location is required"],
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

// Auto-generate eventId (EVT-100001, EVT-100002, etc.)
eventSchema.pre("save", async function () {
  if (!this.eventId) {
    try {
      const lastEvent = await this.constructor.findOne(
        {},
        {},
        { sort: { eventId: -1 } },
      );

      let lastId = 100001;
      if (lastEvent && lastEvent.eventId) {
        const numericPart = parseInt(lastEvent.eventId.split("-")[1]);
        if (!isNaN(numericPart)) {
          lastId = numericPart + 1;
        }
      }

      this.eventId = `EVT-${lastId}`;
      console.log(`✅ Generated eventId: ${this.eventId}`);
    } catch (error) {
      console.error("❌ Error generating eventId:", error);
      throw error;
    }
  }
});

// Virtual field: isPast
eventSchema.virtual("isPast").get(function () {
  const now = new Date();
  return this.dateTo < now;
});

// Virtual field: isFuture
eventSchema.virtual("isFuture").get(function () {
  const now = new Date();
  return this.dateFrom > now;
});

// Virtual field: isOngoing
eventSchema.virtual("isOngoing").get(function () {
  const now = new Date();
  return this.dateFrom <= now && this.dateTo >= now;
});

// Ensure virtuals are included in JSON output
eventSchema.set("toJSON", { virtuals: true });
eventSchema.set("toObject", { virtuals: true });

module.exports = mongoose.model("Event", eventSchema);
