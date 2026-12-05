const net = require("node:net");
const { spawn } = require("node:child_process");

const DB_HOST = process.env.DB_HOST || "db";
const DB_PORT = Number(process.env.DB_PORT || 3306);
const WAIT_TIMEOUT_MS = Number(process.env.DB_WAIT_TIMEOUT_MS || 180000);
const RETRY_DELAY_MS = 2000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const canConnect = () => new Promise((resolve) => {
  const socket = net.createConnection({ host: DB_HOST, port: DB_PORT });
  socket.setTimeout(3000);

  const finish = (result) => {
    socket.removeAllListeners();
    socket.destroy();
    resolve(result);
  };

  socket.once("connect", () => finish(true));
  socket.once("timeout", () => finish(false));
  socket.once("error", () => finish(false));
});

const waitForDatabase = async () => {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  console.log(`Đang chờ MySQL tại ${DB_HOST}:${DB_PORT}...`);

  while (Date.now() < deadline) {
    if (await canConnect()) {
      console.log("MySQL đã sẵn sàng.");
      return;
    }
    await sleep(RETRY_DELAY_MS);
  }

  throw new Error(`MySQL chưa sẵn sàng sau ${Math.round(WAIT_TIMEOUT_MS / 1000)} giây`);
};

const runNodeScript = (script) => new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [script], { stdio: "inherit", env: process.env });

  child.once("error", reject);
  child.once("exit", (code, signal) => {
    if (code === 0) {
      resolve();
      return;
    }
    reject(new Error(`${script} kết thúc với ${signal || `mã ${code}`}`));
  });
});

const bootstrap = async () => {
  await waitForDatabase();

  // init-db tạo database/schema và áp dụng migration; cả hai script đều chạy lại được.
  await runNodeScript("scripts/init-db.js");
  await runNodeScript("scripts/seed-db.js");

  if (process.env.ALLOW_LOCAL_DEMO_SEED === "true") {
    await runNodeScript("scripts/seed-demo-users.js");
  }

  console.log("Khởi động backend...");
  const { startServer } = require("../server");
  const server = await startServer();
  if (!server) process.exit(1);
};

bootstrap().catch((error) => {
  console.error("Không thể khởi động backend trong Docker:", error);
  process.exit(1);
});
