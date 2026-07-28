/**
 * Extract Google Drive File ID from URL
 * @param {string} url - Google Drive shareable URL
 * @returns {string|null} - File ID or null if not found
 */
const extractFileId = (url) => {
  if (!url) return null;

  // Pattern 1: https://drive.google.com/file/d/FILE_ID/view?usp=sharing
  const match1 = url.match(/\/file\/d\/([^/]+)/);
  if (match1) return match1[1];

  // Pattern 2: https://drive.google.com/open?id=FILE_ID
  const match2 = url.match(/[?&]id=([^&]+)/);
  if (match2) return match2[1];

  // Pattern 3: https://drive.google.com/uc?id=FILE_ID&export=download
  const match3 = url.match(/[?&]id=([^&]+)/);
  if (match3) return match3[1];

  // Pattern 4: Short URL: https://drive.google.com/file/d/FILE_ID/view
  const match4 = url.match(/\/d\/([^/]+)/);
  if (match4) return match4[1];

  return null;
};

/**
 * Generate direct download link from Google Drive
 * @param {string} fileId - Google Drive File ID
 * @returns {string} - Direct download URL
 */
const getDownloadLink = (fileId) => {
  return `https://drive.google.com/uc?export=download&id=${fileId}`;
};

/**
 * Generate view link from Google Drive
 * @param {string} fileId - Google Drive File ID
 * @returns {string} - View URL
 */
const getViewLink = (fileId) => {
  return `https://drive.google.com/file/d/${fileId}/view`;
};

/**
 * Get file name from URL (if possible)
 * @param {string} url - Google Drive URL
 * @returns {string} - File name or default
 */
const getFileNameFromUrl = (url) => {
  if (!url) return "document.pdf";

  // Try to extract from URL
  const match = url.match(/[^/]+\.pdf$/i);
  if (match) return match[0];

  // Try to extract from filename parameter
  const filenameMatch = url.match(/[?&]filename=([^&]+)/);
  if (filenameMatch) return decodeURIComponent(filenameMatch[0]);

  return "document.pdf";
};

module.exports = {
  extractFileId,
  getDownloadLink,
  getViewLink,
  getFileNameFromUrl,
};
