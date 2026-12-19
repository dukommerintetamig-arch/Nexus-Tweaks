const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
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
let localServerUrl = "";

function runPowerShell(scriptPath, elevated, stdoutPath, stderrPath) {
  return new Promise((resolve, reject) => {
    let child;
    if (elevated) {
      const psQuote = (value) => "'" + String(value).replace(/'/g, "''") + "'";
      const args = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -File \"" + scriptPath + "\" -Yes";
      const command = "$p = Start-Process -FilePath 'powershell.exe' -ArgumentList " + psQuote(args) + " -Verb RunAs -Wait -PassThru -RedirectStandardOutput " + psQuote(stdoutPath) + " -RedirectStandardError " + psQuote(stderrPath) + "; exit $p.ExitCode";
      child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command], { windowsHide: true });
    } else {
      child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", scriptPath, "-Yes"], { windowsHide: true });
      child.stdout.pipe(require("node:fs").createWriteStream(stdoutPath));
      child.stderr.pipe(require("node:fs").createWriteStream(stderrPath));
    }
    child.on("error", reject);
    child.on("close", (code) => resolve(code ?? 1));
  });
}

ipcMain.handle("nexus:run-tweaks", async (_event, action) => {
  if (!["Apply", "Undo", "Verify"].includes(action)) throw new Error("Unsupported optimization action.");
  if (!localServerUrl) throw new Error("NEXUS local server is not ready.");
  const response = await fetch(localServerUrl + "/api/scripts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "tweaks", action }) });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || payload.message || "Could not prepare the optimization.");
  const tempDir = path.join(app.getPath("temp"), "NexusOptimizer");
  await fs.mkdir(tempDir, { recursive: true });
  const stamp = String(Date.now()) + "-" + String(process.pid);
  const scriptPath = path.join(tempDir, "nexus-" + action.toLowerCase() + "-" + stamp + ".ps1");
  const stdoutPath = path.join(tempDir, "nexus-" + stamp + ".out.txt");
  const stderrPath = path.join(tempDir, "nexus-" + stamp + ".err.txt");
  await fs.writeFile(scriptPath, payload.text, "utf8");
  try {
    const exitCode = await runPowerShell(scriptPath, !!payload.adminRequired, stdoutPath, stderrPath);
    const values = await Promise.all([fs.readFile(stdoutPath, "utf8").catch(() => ""), fs.readFile(stderrPath, "utf8").catch(() => "")]);
    return { action, count: payload.count, adminRequired: !!payload.adminRequired, exitCode, stdout: values[0], stderr: values[1] };
  } finally { await fs.rm(scriptPath, { force: true }).catch(() => {}); }
});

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
  localServerUrl = url;
  await waitForServer(url);
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 1050, minHeight: 700,
    backgroundColor: "#09090f", autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, "electron-preload.cjs"), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  await win.loadURL(url);
}
app.whenReady().then(createWindow).catch((error) => {
  dialog.showErrorBox("NEXUS Optimizer failed to start", String(error?.stack || error));
  app.quit();
});
app.on("window-all-closed", () => app.quit());
