const http = require("http");
const path = require("path");
const fs = require("fs/promises");
const express = require("express");
const multer = require("multer");
const { Command } = require("commander");

/* ================= CLI ================= */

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

/* ========= STORAGE CONSTANTS (IMPORTANT) ========= */

const INVENTORY_FILE = path.join(CACHE_DIR, "inventory.json");

/* ================= HELPERS ================= */

async function ensureStorage() {
  console.log("Initializing storage...");
  console.log("CACHE_DIR:", CACHE_DIR);
  console.log("INVENTORY_FILE:", INVENTORY_FILE);

  await fs.mkdir(CACHE_DIR, { recursive: true });

  try {
    await fs.access(INVENTORY_FILE);
    console.log("inventory.json already exists");
  } catch {
    console.log("Creating inventory.json");
    const initialData = {
      nextId: 1,
      items: []
    };

    await fs.writeFile(
      INVENTORY_FILE,
      JSON.stringify(initialData, null, 2),
      "utf-8"
    );
  }
}

async function loadInventory() {
  const data = await fs.readFile(INVENTORY_FILE, "utf-8");
  return JSON.parse(data);
}

async function saveInventory(data) {
  await fs.writeFile(
    INVENTORY_FILE,
    JSON.stringify(data, null, 2),
    "utf-8"
  );
}

/* ================= APP ================= */

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

app.use(express.json());

/* ================= ROUTES ================= */

app.get("/", (req, res) => {
  res.status(200).send("Inventory service is running");
});

/* ---- HTML FORMS ---- */

app.get("/RegisterForm.html", (req, res) => {
  res.sendFile(path.join(__dirname, "RegisterForm.html"));
});

app.get("/SearchForm.html", (req, res) => {
  res.sendFile(path.join(__dirname, "SearchForm.html"));
});

/* ---- REGISTER ---- */

app.post("/register", upload.single("photo"), async (req, res) => {
  const inventory_name = req.body.inventory_name?.trim();
  const description = req.body.description?.trim() || "";

  if (!inventory_name) {
    return res.status(400).json({ error: "inventory_name is required" });
  }

  const data = await loadInventory();

  const item = {
    id: data.nextId++,
    inventory_name,
    description,
    hasPhoto: false
  };

  data.items.push(item);
  await saveInventory(data);

  res.status(201).json(item);
});

/* ---- GET ALL ---- */

app.get("/inventory", async (req, res) => {
  const data = await loadInventory();
  res.status(200).json(data.items);
});

/* ---- GET BY ID ---- */

app.get("/inventory/:id", async (req, res) => {
  const id = Number(req.params.id);
  const data = await loadInventory();

  const item = data.items.find(i => i.id === id);
  if (!item) {
    return res.status(404).json({ error: "Not found" });
  }

  res.status(200).json(item);
});

/* ---- UPDATE ---- */

app.put("/inventory/:id", async (req, res) => {
  const id = Number(req.params.id);
  const data = await loadInventory();

  const item = data.items.find(i => i.id === id);
  if (!item) {
    return res.status(404).json({ error: "Not found" });
  }

  if (req.body.inventory_name) {
    item.inventory_name = req.body.inventory_name;
  }
  if (req.body.description) {
    item.description = req.body.description;
  }

  await saveInventory(data);
  res.status(200).json(item);
});

/* ---- DELETE ---- */

app.delete("/inventory/:id", async (req, res) => {
  const id = Number(req.params.id);
  const data = await loadInventory();

  const index = data.items.findIndex(i => i.id === id);
  if (index === -1) {
    return res.status(404).json({ error: "Not found" });
  }

  data.items.splice(index, 1);
  await saveInventory(data);

  res.status(200).json({ ok: true });
});

/* ================= SERVER ================= */

(async () => {
  await ensureStorage();

  const server = http.createServer(app);
  server.listen(PORT, HOST, () => {
    console.log(`Server started at http://${HOST}:${PORT}`);
    console.log(`Cache directory: ${CACHE_DIR}`);
  });
})();
