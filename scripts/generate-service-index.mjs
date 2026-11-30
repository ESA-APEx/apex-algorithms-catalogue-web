import fs from "fs";
import path from "path";

/**
 * Generates a small index of the public services (id → title/description).
 *
 * The forum discussion API runs at request time, where the catalogue records are
 * not available, but it needs the service title to create a forum topic on the first
 * message. Bundling this index keeps topic metadata under the catalogue's control
 * instead of trusting values sent by the browser.
 */
const ALGORITHM_CATALOG_DIR = "contents/apex_algorithms/algorithm_catalog";
const OUTPUT_FILE = "src/service-index.json";
const MAX_DESCRIPTION_LENGTH = 500;

const findRecordFiles = (directory) =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      return findRecordFiles(entryPath);
    }
    return entry.isFile() &&
      entry.name.endsWith(".json") &&
      entryPath.split(path.sep).includes("records")
      ? [entryPath]
      : [];
  });

const index = {};
for (const recordPath of findRecordFiles(ALGORITHM_CATALOG_DIR)) {
  try {
    const record = JSON.parse(fs.readFileSync(recordPath, "utf-8"));
    const visibility = record.properties?.visibility || "public";
    if (visibility !== "public" || !record.id || !record.properties?.title) {
      continue;
    }
    index[record.id] = {
      title: record.properties.title,
      description: (record.properties.description || "").slice(
        0,
        MAX_DESCRIPTION_LENGTH,
      ),
    };
  } catch (error) {
    console.error(`Error reading service record ${recordPath}:`, error);
  }
}

fs.writeFileSync(OUTPUT_FILE, JSON.stringify(index, null, 2), "utf-8");
console.log(
  `Service index generated with ${Object.keys(index).length} public services: ${OUTPUT_FILE}`,
);
