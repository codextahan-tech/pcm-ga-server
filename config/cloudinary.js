const cloudinary = require("cloudinary").v2;

const configureCloudinary = () => {
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
};

const uploadToCloudinary = async (fileBuffer, folder = "codex_images") => {
  try {
    const base64String = fileBuffer.toString("base64");

    const result = await cloudinary.uploader.upload(
      `data:image/jpeg;base64,${base64String}`,
      {
        folder: folder,
        resource_type: "auto",
      },
    );

    return result;
  } catch (error) {
    console.error("❌ Cloudinary upload error:", error.message);
    throw error;
  }
};

module.exports = {
  configureCloudinary,
  uploadToCloudinary,
};
