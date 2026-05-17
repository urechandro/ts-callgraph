import * as ts from "typescript";
import * as path from "path";
import * as fs from "fs";

export interface LoadResult {
  program: ts.Program;
  checker: ts.TypeChecker;
  rootDir: string;
  sourceFiles: ts.SourceFile[];
}

/**
 * Loads a TypeScript project from a tsconfig.json path.
 * Returns the program, type checker, and filtered source files
 * (excludes node_modules and .d.ts files).
 */
export function loadProject(tsconfigPath: string, rootDir?: string): LoadResult {
  const configPath = path.resolve(tsconfigPath);
  if (!fs.existsSync(configPath)) {
    throw new Error(`tsconfig not found: ${configPath}`);
  }

  const resolvedRoot = rootDir
    ? path.resolve(rootDir)
    : path.dirname(configPath);

  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) {
    const msg = ts.flattenDiagnosticMessageText(configFile.error.messageText, "\n");
    throw new Error(`Failed to read tsconfig: ${msg}`);
  }

  // When allowJs is enabled but include patterns only cover .ts/.tsx,
  // add .js/.jsx patterns so JS files are picked up by the compiler.
  const config = configFile.config;
  if (config.compilerOptions?.allowJs) {
    const include: string[] = config.include || [];
    const hasJsPattern = include.some(
      (p: string) => p.includes("*.js") || p.includes("*.jsx")
    );
    if (!hasJsPattern) {
      config.include = [...include, "**/*.js", "**/*.jsx"];
    }
  }

  const parsed = ts.parseJsonConfigFileContent(
    config,
    ts.sys,
    resolvedRoot
  );

  if (parsed.errors.length > 0) {
    for (const diag of parsed.errors) {
      const msg = ts.flattenDiagnosticMessageText(diag.messageText, "\n");
      console.error(`tsconfig warning: ${msg}`);
    }
  }

  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();

  const sourceFiles = program
    .getSourceFiles()
    .filter((sf) => {
      const filePath = sf.fileName;
      if (filePath.includes("node_modules")) return false;
      if (filePath.endsWith(".d.ts")) return false;
      if (!filePath.startsWith(resolvedRoot)) return false;
      return true;
    });

  console.error(
    `ts-callgraph: loaded ${sourceFiles.length} source files from ${resolvedRoot}`
  );

  return { program, checker, rootDir: resolvedRoot, sourceFiles };
}
