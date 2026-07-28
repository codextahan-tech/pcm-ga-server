const User = require("../models/userModel");
const Staff = require("../models/staffModel");
const bcrypt = require("bcryptjs");

const ADMIN_USERNAME = "pcmadminuser";
const ADMIN_PASSWORD = "pcmadming@";
const ADMIN_EMAIL = "admin@pcm.org";

const createAdminUser = async () => {
  try {
    const existingAdmin = await User.findOne({ username: ADMIN_USERNAME });
    if (existingAdmin) {
      console.log("✅ Admin user already exists");
      return;
    }

    let staff = await Staff.findOne();
    if (!staff) {
      console.log("📝 Creating placeholder staff...");

      staff = new Staff({
        category: "GA",
        position: "System Administrator",
        name: "System Admin",
        startedDay: new Date(),
        contactNumber1: "0000000000",
        address: "System",
      });

      const lastStaff = await Staff.findOne({}, {}, { sort: { sId: -1 } });
      let lastId = 100001;
      if (lastStaff && lastStaff.sId) {
        const numericPart = parseInt(lastStaff.sId.split("-")[1]);
        if (!isNaN(numericPart)) {
          lastId = numericPart + 1;
        }
      }
      staff.sId = `sid-${lastId}`;
      await staff.save();
      console.log(`✅ Placeholder staff created: ${staff.sId}`);
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(ADMIN_PASSWORD, salt);

    const adminUserData = {
      staffId: staff._id,
      staffSId: staff.sId,
      username: ADMIN_USERNAME,
      email: ADMIN_EMAIL,
      password: hashedPassword,
      role: "admin",
      isActive: true,
      permissions: {
        dashboard: true,
        users: true,
        events: true,
        members: true,
        pcmSynodeNews: true,
        pcmBoardNews: true,
        pcmGaNews: true,
        resources: true,
        staffs: true,
        programmes: true,
        pcmTv: true,
      },
    };

    await User.insertMany([adminUserData]);
  } catch (error) {
    console.error("❌ Error creating admin user:", error.message);
  }
};

module.exports = createAdminUser;
