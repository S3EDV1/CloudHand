import { spawn } from "node:child_process";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, relative, resolve, sep } from "node:path";

export async function findTestFiles(roots, cwd = process.cwd()) {
  const files = [];

  async function walk(directory) {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
      throw error;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const absolutePath = join(directory, entry.name);
      if (entry.isDirectory()) {
        await walk(absolutePath);
      } else if (entry.isFile() && /\.test\.(?:ts|mjs)$/.test(entry.name)) {
        files.push(relative(cwd, absolutePath).split(sep).join("/"));
      }
    }
  }

  for (const root of [...roots].sort()) {
    await walk(resolve(cwd, root));
  }
  return files.sort();
}

async function run() {
  const cwd = process.cwd();
  const files = await findTestFiles(["src", "worker/src", "scripts"], cwd);
  if (files.length === 0) {
    process.stderr.write("No test files were found under src, worker/src, or scripts.\n");
    process.exitCode = 1;
    return;
  }

  const args = [
    "--import",
    "tsx",
    "--test",
    "--test-concurrency=1",
    ...files.map((file) => resolve(cwd, file)),
  ];
  const child = spawn(process.execPath, args, { cwd, stdio: "inherit" });

  child.on("error", (error) => {
    process.stderr.write(`Failed to start Node's test runner: ${error.message}\n`);
    process.exitCode = 1;
  });
  child.on("exit", (code, signal) => {
    process.exitCode = code ?? (signal ? 1 : 1);
  });
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  void run();
}
