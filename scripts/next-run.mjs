import { spawn } from "node:child_process";

const mode = process.argv[2] ?? "dev";
const port = process.env.APP_PORT ?? "3000";
const args = [mode, "--hostname", "127.0.0.1", "--port", port];

const child = spawn("next", args, { stdio: "inherit", shell: true, env: process.env });
child.on("exit", (code) => process.exit(code ?? 0));
