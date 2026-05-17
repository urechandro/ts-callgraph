import * as path from "path";

/**
 * Generates a stable fully-qualified symbol ID.
 *
 * Format:
 *   Top-level: <relative-path-no-ext>.<SymbolName>
 *   Member:    <relative-path-no-ext>.<ClassName>.<MemberName>
 *
 * Examples:
 *   src/auth/middleware.validateToken
 *   src/services/ShipmentService.ShipmentService.create
 *
 * Uses filename (not just directory) because TypeScript files are
 * independently scoped — unlike Go where all files in a directory
 * share one package name.
 */
export function symbolID(
  rootDir: string,
  filePath: string,
  name: string,
  parentName?: string
): string {
  const rel = path.relative(rootDir, filePath);
  const ext = path.extname(rel);
  const base = rel.slice(0, -ext.length).replace(/\\/g, "/");

  if (parentName) {
    return `${base}.${parentName}.${name}`;
  }
  return `${base}.${name}`;
}

/**
 * Extracts the package (directory) portion from a file path,
 * relative to the project root. Uses forward slashes.
 */
export function packageFromFile(rootDir: string, filePath: string): string {
  const rel = path.relative(rootDir, path.dirname(filePath));
  return rel.replace(/\\/g, "/") || ".";
}
