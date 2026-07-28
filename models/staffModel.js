const mongoose = require("mongoose");

const staffsSchema = new mongoose.Schema(
  {
    sId: {
      type: String,
      unique: true,
      index: true,
    },
    category: {
      type: String,
      enum: ["GA", "AMB"],
      required: [true, "Category is required"],
    },
    position: {
      type: String,
      required: [true, "Position is required"],
    },
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
    },
    startedDay: {
      type: Date,
      required: [true, "Started day is required"],
    },
    contactNumber1: {
      type: String,
      required: [true, "Contact number 1 is required"],
      trim: true,
    },
    contactNumber2: {
      type: String,
      trim: true,
    },
    address: {
      type: String,
      required: [true, "Address is required"],
      trim: true,
    },
    image: {
      public_id: {
        type: String,
      },
      url: {
        type: String,
      },
    },
  },
  {
    timestamps: true,
  },
);

staffsSchema.pre("save", async function () {
  if (this.sId) {
    return;
  }

  try {
    const lastStaff = await this.constructor.findOne(
      {},
      {},
      { sort: { sId: -1 } },
    );
    let lastId = 100001;

    if (lastStaff && lastStaff.sId) {
      const numericPart = parseInt(lastStaff.sId.split("-")[1]);
      if (!isNaN(numericPart)) {
        lastId = numericPart + 1;
      }
    }

    this.sId = `sid-${lastId}`;
  } catch (error) {
    console.error("❌ Error generating sId:", error);
    throw error;
  }
});

module.exports = mongoose.model("Staff", staffsSchema);
