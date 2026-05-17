# ts-callgraph

Extract symbols and call edges from TypeScript (and JavaScript) projects using the TypeScript Compiler API. Designed as the TypeScript counterpart to [go-callgraph](https://github.com/urechandro/go-callgraph).

## What it does

Parses a TypeScript project via `ts.createProgram`, walks the AST with full type resolution, and outputs:

- **Symbols** — functions, classes, methods, interfaces, type aliases, enums, exported constants
- **Edges** — call edges (`calls`), interface implementations (`implements`), type references (`uses_type`)

Output is a single JSON object to stdout, ready to pipe into [scout](https://github.com/urechandro/scout) or any other tool.

## Install

```sh
npm install -g ts-callgraph
```

Or use directly with npx:

```sh
npx ts-callgraph --tsconfig ./tsconfig.json
```

## Usage

```sh
ts-callgraph --tsconfig ./tsconfig.json [--root /project] [--exclude test,dist]
```

| Flag | Description | Default |
|---|---|---|
| `--tsconfig` | Path to tsconfig.json | required |
| `--root` | Project root directory | tsconfig directory |
| `--exclude` | Comma-separated patterns to skip | none |

Output goes to stdout (JSON). Diagnostics go to stderr.

## Output format

```json
{
  "symbols": [
    {
      "id": "src/auth/middleware.validateToken",
      "package": "src/auth",
      "name": "validateToken",
      "kind": "func",
      "signature": "validateToken(token: string) => Promise<Claims>",
      "docstring": "Validates a JWT token and returns claims",
      "file": "/project/src/auth/middleware.ts",
      "line_start": 15,
      "line_end": 32,
      "body": "export function validateToken(token: string): Promise<Claims> {\n  ...\n}"
    }
  ],
  "edges": [
    {
      "from_id": "src/auth/middleware.validateToken",
      "to_id": "src/auth/jwt.verifyJWT",
      "kind": "calls"
    },
    {
      "from_id": "src/services/AuthService.AuthService",
      "to_id": "src/interfaces/auth.IAuthProvider",
      "kind": "implements"
    }
  ]
}
```

### Symbol kinds

| Kind | TypeScript construct |
|---|---|
| `func` | Function declarations, arrow functions assigned to `const` |
| `method` | Class methods, property arrow functions |
| `class` | Class declarations |
| `interface` | Interface declarations |
| `type` | Type aliases |
| `enum` | Enum declarations |
| `const` | Exported non-function constants |

### Edge kinds

| Kind | Meaning |
|---|---|
| `calls` | Function/method A calls function/method B |
| `implements` | Class A implements interface B |
| `uses_type` | Function A references type B |

## Symbol ID format

IDs are stable, fully-qualified identifiers built from the file path relative to the project root:

```
<relative-path-without-extension>.<SymbolName>
<relative-path-without-extension>.<ClassName>.<MethodName>
```

Examples:
- `src/auth/middleware.validateToken`
- `src/services/UserService.UserService.create`
- `src/types/order.OrderStatus`

Uses filename (not just directory) because TypeScript files are independently scoped — unlike Go where all files in a directory share a package name.

## As a library

```typescript
import { loadProject, extractSymbols, extractEdges } from "ts-callgraph";

const load = loadProject("./tsconfig.json", "/project");
const symbols = extractSymbols(load);
const edges = extractEdges(load, symbols);
```

## JavaScript support

When the tsconfig has `allowJs: true`, JavaScript (`.js`/`.jsx`) files are automatically included. Type information comes from JSDoc annotations and TypeScript's type inference.

## How it works

1. **Loader** — reads tsconfig.json, creates a `ts.Program` and `TypeChecker`
2. **Extractor** — walks each source file's AST, extracts declarations with positions, signatures (via `checker.typeToString()`), JSDoc docstrings, and full source bodies
3. **Call graph** — walks function/method bodies for `ts.CallExpression` nodes, uses `checker.getSymbolAtLocation()` to resolve call targets through imports, aliases, and type narrowing. Also extracts `implements` edges from class heritage clauses.

No RTA/CHA needed — TypeScript's structural type system and the `TypeChecker` API resolve most dispatch accurately.

## Integration with scout

ts-callgraph is designed to feed into [scout](https://github.com/urechandro/scout), an MCP server for codebase navigation. Scout's Go-side indexer shells out to ts-callgraph and `json.Decode`s the output into its SQLite store — the same store used for Go and proto symbols.

```json
{
  "mcpServers": {
    "scout": {
      "command": "scout-server",
      "args": ["--db", ".scout/index.db", "--watch", "."]
    }
  }
}
```

## License

MIT
