const fs = require("node:fs");
if (!fs.existsSync(".env")) fs.copyFileSync(".env.example", ".env");
console.log(
  "Add server keys in .env, save and run npm run dev. Existing .env values are preserved.",
);
