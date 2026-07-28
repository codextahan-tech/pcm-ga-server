const { validPositions } = require("../utils/constants");

const validateStaffData = (req, res, next) => {
  const { category, position, name, startedDay, contactNumber1, address } =
    req.body;

  if (
    !category ||
    !position ||
    !name ||
    !startedDay ||
    !contactNumber1 ||
    !address
  ) {
    return res.status(400).json({
      success: false,
      message: "Missing required fields",
    });
  }

  if (!["GA", "AMB"].includes(category)) {
    return res.status(400).json({
      success: false,
      message: "Invalid category. Must be GA or AMB",
    });
  }

  if (
    !validPositions[category] ||
    !validPositions[category].includes(position)
  ) {
    return res.status(400).json({
      success: false,
      message: `Invalid position for category ${category}`,
    });
  }

  const date = new Date(startedDay);
  if (isNaN(date.getTime())) {
    return res.status(400).json({
      success: false,
      message: "Invalid date format for startedDay",
    });
  }

  const phoneRegex = /^[\+\d\s\-\(\)]{7,15}$/;
  if (!phoneRegex.test(contactNumber1)) {
    return res.status(400).json({
      success: false,
      message: "Invalid contactNumber1 format",
    });
  }

  if (req.body.contactNumber2 && !phoneRegex.test(req.body.contactNumber2)) {
    return res.status(400).json({
      success: false,
      message: "Invalid contactNumber2 format",
    });
  }

  next();
};

const validateStaffId = (req, res, next) => {
  const { id } = req.params;
  const staffIdRegex = /^sid-\d+$/;

  if (!staffIdRegex.test(id)) {
    return res.status(400).json({
      success: false,
      message: "Invalid staff ID format. Should be like sid-100001",
    });
  }

  next();
};

module.exports = {
  validateStaffData,
  validateStaffId,
};
