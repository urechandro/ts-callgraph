import * as ts from "typescript";
import * as path from "path";
import { Edge, Symbol } from "./types";
import { symbolID } from "./id";
import { LoadResult } from "./loader";

/**
 * Extracts call edges, implements edges, and uses_type edges
 * from the loaded TypeScript project.
 *
 * Uses the TypeChecker to resolve call targets to their declarations,
 * then maps declarations back to symbol IDs via a lookup table built
 * from the extracted symbols.
 */
export function extractEdges(load: LoadResult, symbols: Symbol[]): Edge[] {
  const edges: Edge[] = [];

  // Build a lookup: declaration file+name → symbol ID.
  const symbolByID = new Map<string, Symbol>();
  for (const sym of symbols) {
    symbolByID.set(sym.id, sym);
  }

  // Build a lookup: absolute file + position → symbol ID.
  // Position-based keys avoid name collisions (e.g. a method and a
  // top-level function with the same name in the same file).
  const declToID = new Map<string, string>();
  for (const sym of symbols) {
    const key = `${sym.file}:${sym.line_start}`;
    declToID.set(key, sym.id);
  }

  for (const sourceFile of load.sourceFiles) {
    extractEdgesFromFile(sourceFile, load, declToID, edges);
  }

  // Deduplicate edges.
  const seen = new Set<string>();
  const deduped: Edge[] = [];
  for (const edge of edges) {
    const key = `${edge.from_id}|${edge.to_id}|${edge.kind}`;
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(edge);
    }
  }

  console.error(`ts-callgraph: extracted ${deduped.length} edges`);
  return deduped;
}

function extractEdgesFromFile(
  sourceFile: ts.SourceFile,
  load: LoadResult,
  declToID: Map<string, string>,
  edges: Edge[]
): void {
  const { checker, rootDir } = load;
  const filePath = sourceFile.fileName;

  function visit(node: ts.Node, enclosingID?: string): void {
    // Determine the enclosing symbol ID for this scope.
    let currentID = enclosingID;

    if (ts.isFunctionDeclaration(node) && node.name) {
      currentID = symbolID(rootDir, filePath, node.name.text);
    } else if (ts.isMethodDeclaration(node) && node.name && node.parent) {
      if (ts.isClassDeclaration(node.parent) && node.parent.name) {
        currentID = symbolID(
          rootDir,
          filePath,
          node.name.getText(sourceFile),
          node.parent.name.text
        );
      }
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (
        node.initializer &&
        (ts.isArrowFunction(node.initializer) ||
          ts.isFunctionExpression(node.initializer))
      ) {
        currentID = symbolID(rootDir, filePath, node.name.text);
      }
    }

    // Extract call edges.
    if (ts.isCallExpression(node) && currentID) {
      const calleeID = resolveCallTarget(node, checker, rootDir, declToID);
      if (calleeID && calleeID !== currentID) {
        edges.push({ from_id: currentID, to_id: calleeID, kind: "calls" });
      }
    }

    // Extract implements edges from class heritage clauses.
    if (ts.isClassDeclaration(node) && node.name && node.heritageClauses) {
      const classID = symbolID(rootDir, filePath, node.name.text);
      for (const clause of node.heritageClauses) {
        if (clause.token === ts.SyntaxKind.ImplementsKeyword) {
          for (const expr of clause.types) {
            const implID = resolveTypeReference(expr, checker, rootDir, declToID);
            if (implID) {
              edges.push({ from_id: classID, to_id: implID, kind: "implements" });
            }
          }
        }
      }
    }

    ts.forEachChild(node, (child) => visit(child, currentID));
  }

  ts.forEachChild(sourceFile, (child) => visit(child));
}

function resolveCallTarget(
  call: ts.CallExpression,
  checker: ts.TypeChecker,
  rootDir: string,
  declToID: Map<string, string>
): string | undefined {
  try {
    const symbol = checker.getSymbolAtLocation(call.expression);
    if (!symbol) return undefined;

    const resolved = symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol;

    const decls = resolved.getDeclarations();
    if (!decls || decls.length === 0) return undefined;

    const decl = decls[0];
    const declFile = decl.getSourceFile().fileName;

    // Skip external declarations (node_modules, .d.ts).
    if (declFile.includes("node_modules") || declFile.endsWith(".d.ts")) {
      return undefined;
    }
    if (!declFile.startsWith(rootDir)) return undefined;

    // Resolve via position-based lookup table.
    const declSF = decl.getSourceFile();
    const { line } = declSF.getLineAndCharacterOfPosition(decl.getStart(declSF));
    const key = `${declFile}:${line + 1}`;
    const id = declToID.get(key);
    if (id) return id;

    // Fallback: build ID directly from declaration.
    const name = resolved.getName();
    if (ts.isMethodDeclaration(decl) && ts.isClassDeclaration(decl.parent) && decl.parent.name) {
      return symbolID(rootDir, declFile, name, decl.parent.name.text);
    }
    return symbolID(rootDir, declFile, name);
  } catch {
    return undefined;
  }
}

function resolveTypeReference(
  expr: ts.ExpressionWithTypeArguments,
  checker: ts.TypeChecker,
  rootDir: string,
  declToID: Map<string, string>
): string | undefined {
  try {
    const symbol = checker.getSymbolAtLocation(expr.expression);
    if (!symbol) return undefined;

    const resolved = symbol.flags & ts.SymbolFlags.Alias
      ? checker.getAliasedSymbol(symbol)
      : symbol;

    const decls = resolved.getDeclarations();
    if (!decls || decls.length === 0) return undefined;

    const decl = decls[0];
    const declFile = decl.getSourceFile().fileName;

    if (declFile.includes("node_modules") || declFile.endsWith(".d.ts")) {
      return undefined;
    }

    const declSF = decl.getSourceFile();
    const { line } = declSF.getLineAndCharacterOfPosition(decl.getStart(declSF));
    const key = `${declFile}:${line + 1}`;
    return declToID.get(key) || symbolID(rootDir, declFile, resolved.getName());
  } catch {
    return undefined;
  }
}
