#!/usr/bin/env node

import { loadProject } from "./loader";
import { extractSymbols } from "./extractor";
import { extractEdges } from "./callgraph";
import { Output } from "./types";

function main(): void {
  const args = parseArgs(process.argv.slice(2));

  if (!args.tsconfig) {
    console.error("usage: ts-callgraph --tsconfig <path> [--root <path>] [--exclude <patterns>]");
    process.exit(1);
  }

  try {
    const load = loadProject(args.tsconfig, args.root, args.exclude);
    const symbols = extractSymbols(load);
    const edges = extractEdges(load, symbols);

    const output: Output = { symbols, edges };
    process.stdout.write(JSON.stringify(output));
  } catch (err) {
    console.error(`ts-callgraph: ${err}`);
    process.exit(1);
  }
}

interface Args {
  tsconfig?: string;
  root?: string;
  exclude?: string[];
}

function parseArgs(argv: string[]): Args {
  const args: Args = {};

  for (let i = 0; i < argv.length; i++) {
    switch (argv[i]) {
      case "--tsconfig":
        args.tsconfig = argv[++i];
        break;
      case "--root":
        args.root = argv[++i];
        break;
      case "--exclude":
        args.exclude = argv[++i]?.split(",");
        break;
    }
  }

  return args;
}

main();
