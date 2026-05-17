import * as ts from "typescript";
import { Symbol, SymbolKind } from "./types";
import { symbolID, packageFromFile } from "./id";
import { LoadResult } from "./loader";

/**
 * Extracts all symbols from the loaded TypeScript project.
 * Walks each source file's AST and collects functions, classes,
 * methods, interfaces, type aliases, enums, and exported constants.
 */
export function extractSymbols(load: LoadResult): Symbol[] {
  const symbols: Symbol[] = [];

  for (const sourceFile of load.sourceFiles) {
    extractFromFile(sourceFile, load, symbols);
  }

  console.error(`ts-callgraph: extracted ${symbols.length} symbols`);
  return symbols;
}

function extractFromFile(
  sourceFile: ts.SourceFile,
  load: LoadResult,
  symbols: Symbol[]
): void {
  const { checker, rootDir } = load;
  const filePath = sourceFile.fileName;
  const pkg = packageFromFile(rootDir, filePath);

  function visit(node: ts.Node, parentClassName?: string): void {
    if (ts.isFunctionDeclaration(node) && node.name) {
      symbols.push(
        buildSymbol(node, node.name.text, "func", filePath, pkg, rootDir, checker, sourceFile)
      );
    } else if (ts.isClassDeclaration(node) && node.name) {
      const className = node.name.text;
      symbols.push(
        buildSymbol(node, className, "class", filePath, pkg, rootDir, checker, sourceFile)
      );
      // Visit class members.
      for (const member of node.members) {
        if (ts.isMethodDeclaration(member) && member.name) {
          const memberName = member.name.getText(sourceFile);
          symbols.push(
            buildSymbol(member, memberName, "method", filePath, pkg, rootDir, checker, sourceFile, className)
          );
        } else if (ts.isPropertyDeclaration(member) && member.name && member.initializer) {
          if (ts.isArrowFunction(member.initializer) || ts.isFunctionExpression(member.initializer)) {
            const memberName = member.name.getText(sourceFile);
            symbols.push(
              buildSymbol(member, memberName, "method", filePath, pkg, rootDir, checker, sourceFile, className)
            );
          }
        }
      }
    } else if (ts.isInterfaceDeclaration(node) && node.name) {
      symbols.push(
        buildSymbol(node, node.name.text, "interface", filePath, pkg, rootDir, checker, sourceFile)
      );
    } else if (ts.isTypeAliasDeclaration(node) && node.name) {
      symbols.push(
        buildSymbol(node, node.name.text, "type", filePath, pkg, rootDir, checker, sourceFile)
      );
    } else if (ts.isEnumDeclaration(node) && node.name) {
      symbols.push(
        buildSymbol(node, node.name.text, "enum", filePath, pkg, rootDir, checker, sourceFile)
      );
    } else if (ts.isVariableStatement(node)) {
      const isExported = node.modifiers?.some(
        (m) => m.kind === ts.SyntaxKind.ExportKeyword
      );
      if (isExported) {
        for (const decl of node.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name)) continue;
          const name = decl.name.text;
          const kind: SymbolKind =
            decl.initializer &&
            (ts.isArrowFunction(decl.initializer) ||
              ts.isFunctionExpression(decl.initializer))
              ? "func"
              : "const";
          symbols.push(
            buildSymbol(decl, name, kind, filePath, pkg, rootDir, checker, sourceFile)
          );
        }
      }
    }

    // Don't recurse into class bodies — handled above.
    if (!ts.isClassDeclaration(node)) {
      ts.forEachChild(node, (child) => visit(child, parentClassName));
    }
  }

  ts.forEachChild(sourceFile, (child) => visit(child));
}

function buildSymbol(
  node: ts.Node,
  name: string,
  kind: SymbolKind,
  filePath: string,
  pkg: string,
  rootDir: string,
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile,
  parentName?: string
): Symbol {
  const id = symbolID(rootDir, filePath, name, parentName);
  const { line: startLine } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
  const { line: endLine } = sourceFile.getLineAndCharacterOfPosition(node.getEnd());
  const signature = buildSignature(node, name, kind, checker, sourceFile);
  const docstring = extractDocstring(node, sourceFile);
  const body = node.getText(sourceFile);

  return {
    id,
    package: pkg,
    name,
    kind,
    signature,
    docstring,
    file: filePath,
    line_start: startLine + 1,
    line_end: endLine + 1,
    body,
  };
}

function buildSignature(
  node: ts.Node,
  name: string,
  kind: SymbolKind,
  checker: ts.TypeChecker,
  sourceFile: ts.SourceFile
): string {
  try {
    const symbol = checker.getSymbolAtLocation(
      ts.isVariableDeclaration(node)
        ? (node as ts.VariableDeclaration).name
        : (node as any).name
    );
    if (symbol) {
      const type = checker.typeToString(
        checker.getTypeOfSymbolAtLocation(symbol, node),
        node,
        ts.TypeFormatFlags.NoTruncation
      );
      switch (kind) {
        case "func":
        case "method":
          return `${name}${type.startsWith("(") ? type : ": " + type}`;
        case "class":
          return `class ${name}`;
        case "interface":
          return `interface ${name}`;
        case "type":
          return `type ${name} = ${type}`;
        case "enum":
          return `enum ${name}`;
        case "const":
          return `const ${name}: ${type}`;
      }
    }
  } catch {
    // Fall back to simple signature.
  }
  return `${kind} ${name}`;
}

function extractDocstring(node: ts.Node, sourceFile: ts.SourceFile): string {
  const ranges = ts.getLeadingCommentRanges(sourceFile.text, node.getFullStart());
  if (!ranges || ranges.length === 0) return "";

  // Take the last comment block before the declaration (likely the JSDoc).
  const last = ranges[ranges.length - 1];
  const text = sourceFile.text.slice(last.pos, last.end);

  if (text.startsWith("/**")) {
    return text
      .replace(/^\/\*\*\s*/, "")
      .replace(/\s*\*\/$/, "")
      .replace(/^\s*\*\s?/gm, "")
      .trim();
  }

  if (text.startsWith("//")) {
    return text.replace(/^\/\/\s?/, "").trim();
  }

  return "";
}
