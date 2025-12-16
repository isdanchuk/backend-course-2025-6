const http = require("http");
const path = require("path");
const fs = require("fs/promises");
const fsSync = require("fs");
const express = require("express");
const multer = require("multer");
const { Command } = require("commander");
const swaggerUi = require("swagger-ui-express");
const swaggerJsdoc = require("swagger-jsdoc");

/* ================= CLI ================= */

const program = new Command();
program
  .requiredOption("--host <host>")
  .requiredOption("--port <number>")
  .requiredOption("--cache <path>");

program.parse(process.argv);
const opts = program.opts();

const HOST = opts.host;
const PORT = Number(opts.port);
const CACHE_DIR = path.resolve(process.cwd(), opts.cache);

/* ================= PATHS ================= */

const INVENTORY_FILE = path.join(CACHE_DIR, "inventory.json");
const PHOTOS_DIR = path.join(CACHE_DIR, "photos");

/* ================= STORAGE ================= */

async function ensureStorage() {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.mkdir(PHOTOS_DIR, { recursive: true });

  try {
    await fs.access(INVENTORY_FILE);
  } catch {
    const init = { nextId: 1, items: [] };
    await fs.writeFile(INVENTORY_FILE, JSON.stringify(init, null, 2));
  }
}

async function loadInventory() {
  return JSON.parse(await fs.readFile(INVENTORY_FILE, "utf-8"));
}

async function saveInventory(data) {
  await fs.writeFile(INVENTORY_FILE, JSON.stringify(data, null, 2));
}

/* ================= APP ================= */

const app = express();
app.use(express.json());

const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (req, file, cb) => {
    file.mimetype === "image/jpeg"
      ? cb(null, true)
      : cb(new Error("Only JPEG allowed"));
  }
});

/* ================= ROUTES ================= */

app.get("/", (req, res) => {
  res.send("Inventory service running");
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
  const name = req.body.inventory_name?.trim();
  if (!name) {
    return res.status(400).json({ error: "inventory_name is required" });
  }

  const data = await loadInventory();
  const item = {
    id: data.nextId++,
    inventory_name: name,
    description: req.body.description || "",
    hasPhoto: false
  };

  if (req.file) {
    await fs.writeFile(
      path.join(PHOTOS_DIR, `${item.id}.jpg`),
      req.file.buffer
    );
    item.hasPhoto = true;
  }

  data.items.push(item);
  await saveInventory(data);

  res.status(201).json(item);
});

/* ---- INVENTORY CRUD ---- */

app.get("/inventory", async (req, res) => {
  res.json((await loadInventory()).items);
});

app.get("/inventory/:id", async (req, res) => {
  const id = Number(req.params.id);
  const item = (await loadInventory()).items.find(i => i.id === id);
  item ? res.json(item) : res.status(404).json({ error: "Not found" });
});

app.put("/inventory/:id", async (req, res) => {
  const data = await loadInventory();
  const item = data.items.find(i => i.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: "Not found" });

  if (req.body.inventory_name) item.inventory_name = req.body.inventory_name;
  if (req.body.description) item.description = req.body.description;

  await saveInventory(data);
  res.json(item);
});

app.delete("/inventory/:id", async (req, res) => {
  const data = await loadInventory();
  const idx = data.items.findIndex(i => i.id === Number(req.params.id));
  if (idx === -1) return res.status(404).json({ error: "Not found" });

  const photo = path.join(PHOTOS_DIR, `${data.items[idx].id}.jpg`);
  if (fsSync.existsSync(photo)) fsSync.unlinkSync(photo);

  data.items.splice(idx, 1);
  await saveInventory(data);

  res.json({ ok: true });
});

/* ---- PHOTO ---- */

app.get("/inventory/:id/photo", async (req, res) => {
  const photo = path.join(PHOTOS_DIR, `${req.params.id}.jpg`);
  if (!fsSync.existsSync(photo)) {
    return res.status(404).json({ error: "Photo not found" });
  }
  res.setHeader("Content-Type", "image/jpeg");
  fsSync.createReadStream(photo).pipe(res);
});

app.put("/inventory/:id/photo", upload.single("photo"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "photo required" });

  const data = await loadInventory();
  const item = data.items.find(i => i.id === Number(req.params.id));
  if (!item) return res.status(404).json({ error: "Not found" });

  await fs.writeFile(
    path.join(PHOTOS_DIR, `${item.id}.jpg`),
    req.file.buffer
  );
  item.hasPhoto = true;
  await saveInventory(data);

  res.json({ ok: true });
});

/* ---- SEARCH ---- */

app.get("/search", async (req, res) => {
  const id = Number(req.query.id);
  if (!id) return res.status(400).json({ error: "id is required" });

  const item = (await loadInventory()).items.find(i => i.id === id);
  if (!item) return res.status(404).json({ error: "Not found" });

  const result = { ...item };
  if (req.query.includePhoto && item.hasPhoto) {
    result.description += `\nPhoto: /inventory/${id}/photo`;
  }

  res.json(result);
});

app.post(
  "/search",
  express.urlencoded({ extended: false }),
  async (req, res) => {
    const id = Number(req.body.id);
    if (!id) return res.status(400).json({ error: "id is required" });

    const item = (await loadInventory()).items.find(i => i.id === id);
    if (!item) return res.status(404).json({ error: "Not found" });

    const result = { ...item };
    if (req.body.has_photo && item.hasPhoto) {
      result.description += `\nPhoto: /inventory/${id}/photo`;
    }

    res.json(result);
  }
);

/* ---- 405 Method Not Allowed ---- */

function methodNotAllowed(allowed) {
  return (req, res) => {
    res.setHeader("Allow", allowed.join(", "));
    res.status(405).json({ error: "Method not allowed" });
  };
}

app.all("/register", methodNotAllowed(["POST"]));
app.all("/inventory", methodNotAllowed(["GET"]));
app.all("/inventory/:id", methodNotAllowed(["GET", "PUT", "DELETE"]));
app.all("/inventory/:id/photo", methodNotAllowed(["GET", "PUT"]));
app.all("/search", methodNotAllowed(["GET", "POST"]));

/* ---- SWAGGER ---- */

const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: "3.0.0",
    info: {
      title: "Inventory Service API",
      version: "1.0.0"
    }
  },
  apis: [__filename]
});

app.use("/docs", swaggerUi.serve, swaggerUi.setup(swaggerSpec));

/* ================= SERVER ================= */

(async () => {
  await ensureStorage();
  http.createServer(app).listen(PORT, HOST, () => {
    console.log(`Server started at http://${HOST}:${PORT}`);
  });
})();
