import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_CONFIG,
  DEFAULT_KEYWORDS,
  DEFAULT_RISK_TYPES,
  DEFAULT_SIMILARITY,
  DEFAULT_THRESHOLDS,
  buildBriefModel,
  challengeAt,
  readinessFromVerdicts,
  renderBriefHtml,
} from "../src/index.js";
import type { BriefVerdict } from "../src/index.js";
import { CONFIG, precedentHistory, targetEpic } from "./fixtures.js";

const pack = challengeAt(targetEpic(), "2024-05-01T00:00:00.000Z", precedentHistory(), CONFIG);

describe("readiness scoring", () => {
  const verdicts: BriefVerdict[] = [
    { dimension: "dependencies", verdict: "accepted", reason: "Named an owner and date." },
    { dimension: "scope", verdict: "vague", reason: "No specifics." },
    { dimension: "ownership", verdict: "accepted", reason: "Named owner." },
    { dimension: "rollback", verdict: "unanswered", reason: "No answer was provided." },
  ];

  it("scores accepted answers as n/m fractions and keeps open items", () => {
    const r = readinessFromVerdicts(verdicts, CONFIG);
    expect(r.readiness).toEqual({
      dependencies: "1/1",
      scope: "0/1",
      ownership: "1/1",
      rollback: "0/1",
      testing: "0/1",
    });
    expect(r.openItems.map((o) => o.dimension)).toEqual(["scope", "rollback", "testing"]);
    expect(r.openItems[0].verdict).toBe("vague");
    expect(r.openItems[2].verdict).toBeNull();
  });

  it("treats missing verdicts as unanswered open items", () => {
    const r = readinessFromVerdicts(null, CONFIG);
    expect(Object.values(r.readiness).every((s) => s === "0/1")).toBe(true);
    expect(r.openItems).toHaveLength(5);
  });
});

describe("brief model and Confluence HTML", () => {
  const verdicts: BriefVerdict[] = [
    { dimension: "dependencies", verdict: "accepted", reason: "Named HIST-1 evidence handled by Alice Njoroge by 2024-06-01." },
    { dimension: "scope", verdict: "vague", reason: "No specifics." },
    { dimension: "ownership", verdict: "accepted", reason: "Named owner." },
    { dimension: "rollback", verdict: "unanswered", reason: "Not answered." },
  ];

  it("builds a model with verdicts, decisions, tiers and provenance", () => {
    const model = buildBriefModel({
      pack,
      config: CONFIG,
      verdicts,
      decisions: [
        { type: "dependencies", decision: "approved", summary: "Platform dependency risk" },
        {
          type: "testing",
          decision: "dismissed",
          summary: "No test child or test label",
          dismissalReason: "Tests are tracked in the QA plan",
        },
      ],
      tierByType: { dependencies: "weak" },
      provenanceLabel: "Live",
      dataSourceLabel: "Public Jira data (Apache)",
      generatedAt: "2024-05-01T12:00:00.000Z",
    });
    expect(model.epicId).toBe("EP-1");
    expect(model.readiness.dependencies).toBe("1/1");
    expect(model.openItems.map((o) => o.dimension)).toEqual(["scope", "rollback", "testing"]);
    expect(model.risks.length).toBeGreaterThan(0);
    const dep = model.risks.find((r) => r.type === "dependencies")!;
    expect(dep.decision).toBe("approved");
    expect(dep.summary).toBe("Platform dependency risk");
    expect(dep.tier).toBe("weak");
    expect(dep.label).toBe("Dependencies");
    const testing = model.risks.find((r) => r.type === "testing");
    if (testing) {
      expect(testing.decision).toBe("dismissed");
      expect(testing.dismissalReason).toBe("Tests are tracked in the QA plan");
    }
  });

  it("renders self-contained Confluence storage HTML with citations and provenance", () => {
    const model = buildBriefModel({
      pack,
      config: CONFIG,
      verdicts,
      decisions: [{ type: "dependencies", decision: "approved", summary: "Platform dependency risk" }],
      tierByType: { dependencies: "weak" },
      provenanceLabel: "Live",
      dataSourceLabel: "Public Jira data (Apache)",
      generatedAt: "2024-05-01T12:00:00.000Z",
    });
    const html = renderBriefHtml(model, { issueBaseUrl: "https://site.example.test" });
    expect(html).toContain("Premortem readiness brief: EP-1");
    expect(html).toContain("Precedent-based");
    expect(html).toContain("Live");
    expect(html).toContain("Public Jira data (Apache)");
    expect(html).toContain("1/1");
    expect(html).toContain("0/1");
    expect(html).toContain("HIST-1");
    expect(html).toContain("https://issues.example.test/browse/HIST-1");
    expect(html).toContain("Unknown outcomes are excluded from the rate");
    expect(html).toContain("never treated as hits");
    expect(html).toContain("Structural checks");
  });

  it("renders structural-only mode with an explicit warning", () => {
    const small = precedentHistory().slice(0, 2);
    const structPack = challengeAt(targetEpic(), "2024-05-01T00:00:00.000Z", small, CONFIG);
    const model = buildBriefModel({
      pack: structPack,
      config: CONFIG,
      verdicts: [],
      provenanceLabel: "Live",
      dataSourceLabel: "Backfilled Jira history",
      generatedAt: "2024-05-01T12:00:00.000Z",
    });
    expect(model.mode).toBe("structural");
    const html = renderBriefHtml(model);
    expect(html).toContain("Structural only: insufficient precedent");
    expect(html).toContain("no precedent-based risks were emitted");
    expect(html).not.toContain("<script>");
  });

  it("escapes untrusted text in answers and risk summaries", () => {
    const model = buildBriefModel({
      pack,
      config: CONFIG,
      verdicts: [{ dimension: "scope", verdict: "vague", reason: "<script>alert('x')</script>" }],
      decisions: [
        {
          type: "dependencies",
          decision: "approved",
          summary: '<img src=x onerror="alert(1)"> & "quoted"',
          description: "Uses <b>tags</b>",
        },
      ],
      provenanceLabel: "Live",
      dataSourceLabel: "Test",
      generatedAt: "2024-05-01T12:00:00.000Z",
    });
    const html = renderBriefHtml(model);
    expect(html).not.toContain("<script>alert('x')</script>");
    expect(html).toContain("&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt;");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &quot;quoted&quot;");
    expect(html).not.toContain("<b>tags</b>");
  });
});

describe("config files match code defaults", () => {
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../../../config/${name}`, import.meta.url), "utf8"));

  it("thresholds.json matches DEFAULT_THRESHOLDS", () => {
    expect(read("thresholds.json")).toEqual(DEFAULT_THRESHOLDS);
  });
  it("similarity.json matches DEFAULT_SIMILARITY", () => {
    expect(read("similarity.json")).toEqual(DEFAULT_SIMILARITY);
  });
  it("keywords.json matches DEFAULT_KEYWORDS", () => {
    expect(read("keywords.json")).toEqual(DEFAULT_KEYWORDS);
  });
  it("risk-types.json matches DEFAULT_RISK_TYPES", () => {
    expect(read("risk-types.json")).toEqual(DEFAULT_RISK_TYPES);
  });
  it("DEFAULT_CONFIG composes the defaults", () => {
    expect(DEFAULT_CONFIG.thresholds).toBe(DEFAULT_THRESHOLDS);
    expect(DEFAULT_CONFIG.similarity).toBe(DEFAULT_SIMILARITY);
  });
});
