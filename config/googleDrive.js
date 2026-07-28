const { google } = require("googleapis");
const stream = require("stream");
const fs = require("fs");
const path = require("path");

// Load credentials from environment or file
const credentials = process.env.GOOGLE_DRIVE_CREDENTIALS
  ? JSON.parse(process.env.GOOGLE_DRIVE_CREDENTIALS)
  : require("../config/googleDriveCredentials.json");

// Initialize auth
const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: credentials.client_email,
    private_key: credentials.private_key.replace(/\\n/g, "\n"),
  },
  scopes: ["https://www.googleapis.com/auth/drive.file"],
});

const drive = google.drive({ version: "v3", auth });

/**
 * Upload file to Google Drive
 * @param {Buffer} fileBuffer - File buffer
 * @param {string} fileName - Original file name
 * @param {string} mimeType - File MIME type
 * @param {string} folderId - Google Drive folder ID (optional)
 * @returns {Promise<Object>} - File metadata
 */
const uploadToGoogleDrive = async (
  fileBuffer,
  fileName,
  mimeType,
  folderId = null,
) => {
  try {
    // Create a readable stream from buffer
    const bufferStream = new stream.PassThrough();
    bufferStream.end(fileBuffer);

    // Prepare file metadata
    const fileMetadata = {
      name: fileName,
      parents: folderId ? [folderId] : [process.env.GOOGLE_DRIVE_FOLDER_ID],
    };

    const media = {
      mimeType: mimeType || "application/pdf",
      body: bufferStream,
    };

    // Upload file
    const response = await drive.files.create({
      resource: fileMetadata,
      media: media,
      fields:
        "id, name, webViewLink, webContentLink, mimeType, size, createdTime, parents",
    });

    console.log(`✅ File uploaded to Google Drive: ${response.data.id}`);

    // Make file publicly accessible (for viewing/downloading)
    await drive.permissions.create({
      fileId: response.data.id,
      requestBody: {
        role: "reader",
        type: "anyone",
      },
    });

    // Get the file with all links
    const file = await drive.files.get({
      fileId: response.data.id,
      fields:
        "id, name, webViewLink, webContentLink, mimeType, size, createdTime",
    });

    return {
      fileId: file.data.id,
      fileName: file.data.name,
      webViewLink: file.data.webViewLink,
      webContentLink: file.data.webContentLink,
      mimeType: file.data.mimeType,
      size: file.data.size,
      createdTime: file.data.createdTime,
    };
  } catch (error) {
    console.error("❌ Google Drive upload error:", error);
    throw new Error(`Failed to upload to Google Drive: ${error.message}`);
  }
};

/**
 * Delete file from Google Drive
 * @param {string} fileId - Google Drive file ID
 * @returns {Promise<Object>}
 */
const deleteFromGoogleDrive = async (fileId) => {
  try {
    await drive.files.delete({
      fileId: fileId,
    });
    console.log(`🗑️ File deleted from Google Drive: ${fileId}`);
    return { success: true, fileId };
  } catch (error) {
    console.error("❌ Google Drive delete error:", error);
    throw new Error(`Failed to delete from Google Drive: ${error.message}`);
  }
};

/**
 * Get file info from Google Drive
 * @param {string} fileId - Google Drive file ID
 * @returns {Promise<Object>}
 */
const getFileInfo = async (fileId) => {
  try {
    const response = await drive.files.get({
      fileId: fileId,
      fields:
        "id, name, webViewLink, webContentLink, mimeType, size, createdTime, parents",
    });
    return response.data;
  } catch (error) {
    console.error("❌ Google Drive get file error:", error);
    throw new Error(`Failed to get file info: ${error.message}`);
  }
};

module.exports = {
  uploadToGoogleDrive,
  deleteFromGoogleDrive,
  getFileInfo,
};
