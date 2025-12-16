const http = require("http");
const path = require("path");
const fs = require("fs/promises");
const express = require("express");
const { Command } = require("commander");

const program = new Command();
program
  .requiredOption("--host <host>", "server host")
  .requiredOption("--port <number>", "server port")
  .requiredOption("--cache <path>", "cache directory");

program.parse(process.argv);
const opts = program.opts();

const HOST = opts.host;
const PORT = Number(opts.port);
const CACHE_DIR = path.resolve(process.cwd(), opts.cache);

async function ensureCache() {
  await fs.mkdir(CACHE_DIR, { recursive: true });
}

const app = express();

app.get("/RegisterForm.html", (req, res) => {
  res.sendFile(path.join(__dirname, "RegisterForm.html"));
});

app.get("/SearchForm.html", (req, res) => {
  res.sendFile(path.join(__dirname, "SearchForm.html"));
});

app.get("/", (req, res) => {
  res.status(200).type("text/plain").send("OK");
});

(async () => {
  await ensureCache();

  const server = http.createServer(app);
  server.listen(PORT, HOST, () => {
    console.log(`Server started at http://${HOST}:${PORT}`);
    console.log(`Cache directory: ${opts.cache}`);
  });
})();
