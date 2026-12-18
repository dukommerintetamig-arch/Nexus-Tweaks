const { app, BrowserWindow, dialog } = require("electron");
const net = require("node:net");
const path = require("node:path");
const Module = require("node:module");

async function reservePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 3210;
      server.close((error) => error ? reject(error) : resolve(port));
    });
  });
}
async function waitForServer(url) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    try { const response = await fetch(url); if (response.ok || response.status < 500) return; } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("NEXUS local server did not start within 30 seconds.");
}
async function createWindow() {
  const appDir = path.join(process.resourcesPath, "app");
  const port = await reservePort();
  Object.assign(process.env, {
    NODE_ENV: "production", PORT: String(port), HOSTNAME: "127.0.0.1",
    NEXT_TELEMETRY_DISABLED: "1",
    NEXUS_DATA_DIR: path.join(app.getPath("userData"), "database"),
  });
  process.chdir(appDir);
  // Resolve server-side packages from the standalone application directory.
  process.env.NODE_PATH = [path.join(appDir, "node_modules"), process.env.NODE_PATH]
    .filter(Boolean)
    .join(path.delimiter);
  Module._initPaths();
  require(path.join(appDir, "server.js"));
  const url = `http://127.0.0.1:${port}`;
  await waitForServer(url);
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1050, minHeight: 700,
    backgroundColor: "#09090f", autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  await win.loadURL(url);
}
app.whenReady().then(createWindow).catch((error) => {
  dialog.showErrorBox("NEXUS Optimizer failed to start", String(error?.stack || error));
  app.quit();
});
app.on("window-all-closed", () => app.quit());
