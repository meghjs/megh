// Inside the image: point @meghjs/core and @meghjs/cli at the tarballs packed
// from this repo, instead of the file:../../packages links, which don't
// exist in the image. Outside this repo, use the npm versions and drop this.
const fs = require("fs");
const dir = process.argv[2];
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const tarballs = fs.readdirSync(dir);
for (const name of ["core", "cli"]) {
  const file = tarballs.find((f) => f.startsWith(`meghjs-${name}-`));
  if (!file) throw new Error(`No meghjs-${name}-*.tgz in ${dir}`);
  pkg.dependencies[`@meghjs/${name}`] = `file:${dir}/${file}`;
}
fs.writeFileSync("package.json", JSON.stringify(pkg, null, 2) + "\n");
