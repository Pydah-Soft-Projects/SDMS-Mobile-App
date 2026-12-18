const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const appJsonPath = path.join(rootDir, 'app.json');
const pkgJsonPath = path.join(rootDir, 'package.json');

const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));
const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));

const currentVersion = String(appJson?.expo?.version || pkgJson?.version || '1.0.0').trim();
const match = currentVersion.match(/^(\d+)\.(\d+)\.(\d+)(.*)$/);
if (!match) {
  console.error(`Invalid semver version "${currentVersion}" in app.json`);
  process.exit(1);
}

const nextVersion = `${match[1]}.${match[2]}.${Number(match[3]) + 1}${match[4] || ''}`;

appJson.expo.version = nextVersion;
pkgJson.version = nextVersion;

fs.writeFileSync(appJsonPath, `${JSON.stringify(appJson, null, 2)}\n`, 'utf8');
fs.writeFileSync(pkgJsonPath, `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf8');

console.log(`Bumped app version: ${currentVersion} -> ${nextVersion}`);
