import type { Citation, Dimension, EpicSnapshot, StructuralFinding } from "./schema.js";
import type { PremortemConfig } from "./config.js";
export declare function structuralChecks(snapshot: EpicSnapshot, asOfIso: string, config: PremortemConfig): StructuralFinding[];
export declare function structuralCitations(findings: StructuralFinding[], type: Dimension, snapshot: EpicSnapshot): Citation[];
