// `npm run bench:docker`: run the benchmarks on Linux in Docker.
//
// Packs the local @meghjs/core, builds the image (see Dockerfile), runs
// run.js in a container and writes results.json here. Takes the same
// variables as `npm run bench` (ONLY, DURATION, RUNS, ROUNDS, CONNECTIONS)
// plus:
//
//   BASELINE=0.8.0      also run a published core, as the megh-baseline server
//   NODE_VERSION=24.14.0  the node image tag
//
// MEGH_* variables are passed to the servers, e.g. MEGH_FAST_HANDLER=0.
const { execFileSync, execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const IMAGE = "megh-bench";
const core = path.resolve(__dirname, "../packages/core");
const out = path.join(__dirname, ".megh");
const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: "inherit", ...opts });

try {
  execFileSync("docker", ["version", "--format", "{{.Server.Version}}"], {
    stdio: "ignore",
  });
} catch {
  console.error("Docker is not running (or not installed).");
  process.exit(1);
}

// Pack the local core (as setup.js does) for the image to install.
execSync("npm run build", { cwd: core, stdio: "inherit" });
fs.mkdirSync(out, { recursive: true });
const packed = execSync(`npm pack --silent --pack-destination "${out}"`, {
  cwd: core,
  encoding: "utf8",
})
  .trim()
  .split("\n")
  .pop();
fs.renameSync(path.join(out, packed), path.join(out, "meghjs-core.tgz"));

const { BASELINE = "", NODE_VERSION = "24.14.0" } = process.env;
run(
  "docker",
  [
    "build",
    "-t",
    IMAGE,
    "--build-arg",
    `NODE_VERSION=${NODE_VERSION}`,
    "--build-arg",
    `BASELINE=${BASELINE}`,
    ".",
  ],
  { cwd: __dirname },
);

// Without ONLY, every server, with the baseline right after Megh.
const servers =
  process.env.ONLY ||
  [
    "fastify",
    "megh",
    ...(BASELINE ? ["megh-baseline"] : []),
    "nest-fastify",
    "express",
    "nest-express",
  ].join(",");

const pass = ["DURATION", "RUNS", "ROUNDS", "CONNECTIONS"]
  .concat(Object.keys(process.env).filter((k) => k.startsWith("MEGH_")))
  .filter((k) => process.env[k] !== undefined)
  .flatMap((k) => ["-e", `${k}=${process.env[k]}`]);

// On a Linux host, write results.json as the calling user, not root.
const user = process.getuid
  ? ["-u", `${process.getuid()}:${process.getgid()}`]
  : [];

run("docker", [
  "run",
  "--rm",
  ...user,
  "-e",
  `ONLY=${servers}`,
  ...pass,
  "-e",
  "RESULTS=/out/results.json",
  "-v",
  `${__dirname}:/out`,
  IMAGE,
]);
console.log(`\nResults: ${path.join(__dirname, "results.json")}`);
