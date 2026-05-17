/**
 * All field names use snake_case to match scout's Go JSON struct tags.
 * These types define the contract between ts-callgraph and scout's Go indexer.
 */

export type SymbolKind =
  | "func"
  | "method"
  | "class"
  | "interface"
  | "type"
  | "enum"
  | "const";

export type EdgeKind = "calls" | "implements" | "uses_type";

export interface Symbol {
  id: string;
  package: string;
  name: string;
  kind: SymbolKind;
  signature: string;
  docstring: string;
  file: string;
  line_start: number;
  line_end: number;
  body: string;
}

export interface Edge {
  from_id: string;
  to_id: string;
  kind: EdgeKind;
}

export interface Output {
  symbols: Symbol[];
  edges: Edge[];
}
