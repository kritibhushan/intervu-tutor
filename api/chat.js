// Vercel serverless entry point (local dev uses server.js)
module.exports = require("../chat-handler");
module.exports.config = { api: { bodyParser: { sizeLimit: "100kb" } } };
