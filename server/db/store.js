import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const clone = (value) => structuredClone(value);

/**
 * Tiny document store with atomic JSON persistence.
 * Collections are arrays of flat documents; every document gets an id and timestamps.
 * The store is intentionally synchronous so route handlers can compose multi-collection
 * changes without interleaving. Swap this adapter for Postgres/Prisma in production.
 */
export class JsonStore {
  constructor({ dir, seedFactory }) {
    this.dir = dir;
    this.file = path.join(dir, 'db.json');
    this.data = { version: 1, collections: {} };
    this.persistTimer = null;
    this.loadedFromDisk = false;
    fs.mkdirSync(dir, { recursive: true });
    this.load(seedFactory);
  }

  load(seedFactory) {
    if (fs.existsSync(this.file)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.data = { version: 1, collections: parsed.collections || {} };
        this.loadedFromDisk = true;
        return;
      } catch (error) {
        throw new Error(`Unable to read store at ${this.file}: ${error.message}`);
      }
    }
    this.data.collections = seedFactory ? seedFactory() : {};
    this.persist();
  }

  ensure(name) {
    if (!Array.isArray(this.data.collections[name])) this.data.collections[name] = [];
    return this.data.collections[name];
  }

  all(name, filter) {
    const rows = this.ensure(name);
    return clone(filter ? rows.filter(filter) : rows);
  }

  find(name, predicate) {
    const row = this.ensure(name).find(predicate);
    return row ? clone(row) : null;
  }

  get(name, id) {
    return this.find(name, (row) => row.id === id);
  }

  count(name, predicate) {
    const rows = this.ensure(name);
    return predicate ? rows.filter(predicate).length : rows.length;
  }

  insert(name, document) {
    const timestamp = new Date().toISOString();
    const row = {
      ...document,
      id: document.id || `id_${crypto.randomUUID()}`,
      createdAt: document.createdAt || timestamp,
    };
    row.updatedAt = document.updatedAt || row.createdAt;
    this.ensure(name).push(row);
    this.markDirty();
    return clone(row);
  }

  update(name, id, patch) {
    const rows = this.ensure(name);
    const index = rows.findIndex((row) => row.id === id);
    if (index === -1) return null;
    rows[index] = { ...rows[index], ...patch, id, updatedAt: new Date().toISOString() };
    this.markDirty();
    return clone(rows[index]);
  }

  remove(name, id) {
    const rows = this.ensure(name);
    const index = rows.findIndex((row) => row.id === id);
    if (index === -1) return false;
    rows.splice(index, 1);
    this.markDirty();
    return true;
  }

  markDirty() {
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      try {
        this.persist();
      } catch (error) {
        console.error('[store] failed to persist:', error);
      }
    }, 80);
  }

  persist() {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  close() {
    this.persist();
  }
}
