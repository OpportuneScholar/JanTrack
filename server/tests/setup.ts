// Tests exercise the no-external-service paths (keyword AI, local storage).
// Real keys live in server/.env for development; keep them out of the test process.
process.env.GEMINI_API_KEY = '';
process.env.CLOUDINARY_CLOUD_NAME = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.CLOUDINARY_API_SECRET = '';
process.env.MONGODB_URI = '';