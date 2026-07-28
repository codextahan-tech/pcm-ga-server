const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const userSchema = new mongoose.Schema(
  {
    staffId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Staff",
      required: true,
      unique: true,
    },
    staffSId: {
      type: String,
    },
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    password: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ["admin", "manager", "editor", "viewer"],
      default: "viewer",
    },
    permissions: {
      dashboard: { type: Boolean, default: true },
      users: { type: Boolean, default: false },
      events: { type: Boolean, default: false },
      members: { type: Boolean, default: false },
      pcmSynodeNews: { type: Boolean, default: false },
      pcmBoardNews: { type: Boolean, default: false },
      pcmGaNews: { type: Boolean, default: false },
      resources: { type: Boolean, default: false },
      staffs: { type: Boolean, default: false },
      programmes: { type: Boolean, default: false },
      pcmTv: { type: Boolean, default: false },
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLogin: {
      type: Date,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  {
    timestamps: true,
  },
);

// ============================================
// PRE-SAVE: Hash password
// ============================================
userSchema.pre("save", async function () {
  if (!this.isModified("password")) {
    return;
  }
  if (this.password.startsWith("$2b$")) {
    return;
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

// ============================================
// PRE-SAVE: Auto-fill staffSId
// ============================================
userSchema.pre("save", async function () {
  if (!this.staffSId && this.staffId) {
    try {
      const Staff = mongoose.model("Staff");
      const staff = await Staff.findById(this.staffId);
      if (staff && staff.sId) {
        this.staffSId = staff.sId;
      }
    } catch (error) {
      console.error("Error auto-filling staffSId:", error);
    }
  }
});

// ============================================
// METHOD: Compare password (FIXED)
// ============================================
userSchema.methods.comparePassword = async function (candidatePassword) {
  if (!candidatePassword || !this.password) {
    return false;
  }
  try {
    const result = await bcrypt.compare(candidatePassword, this.password);

    return result;
  } catch (error) {
    console.error("❌ Password comparison error:", error);
    return false;
  }
};

// ============================================
// METHOD: Remove password from JSON
// ============================================
userSchema.methods.toJSON = function () {
  const user = this.toObject();
  delete user.password;
  return user;
};

module.exports = mongoose.model("User", userSchema);
