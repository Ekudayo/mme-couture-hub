import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataFile = path.join(root, 'data', 'db.json');
const uploadsDir = path.join(root, 'uploads');

if (fs.existsSync(dataFile)) {
  fs.rmSync(dataFile, { force: true });
  console.log('Removed data/db.json. It will be re-seeded on the next start.');
}

if (fs.existsSync(uploadsDir)) {
  for (const entry of fs.readdirSync(uploadsDir)) {
    if (entry === '.gitkeep') continue;
    fs.rmSync(path.join(uploadsDir, entry), { force: true, recursive: true });
  }
  console.log('Cleared uploaded files.');
}
