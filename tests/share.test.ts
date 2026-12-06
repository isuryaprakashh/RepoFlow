import { describe, expect, it } from "vitest";
import { checkSvg, MAX_SVG_BYTES } from "../src/lib/share";

const ok = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';

describe("checkSvg (SVG served from our own origin must not run script)", () => {
  it("accepts a plain svg", () => expect(checkSvg(ok)).toBeNull());
  it("rejects non-svg", () => expect(checkSvg("<html></html>")).not.toBeNull());
  it.each([
    ["script", '<svg><script>alert(1)</script></svg>'],
    ["foreignObject", "<svg><foreignObject/></svg>"],
    ["onload handler", '<svg onload="x()"></svg>'],
    ["javascript url", '<svg><a xlink:href="javascript:x()"/></svg>'],
    ["external href", '<svg><a href="https://evil.test"/></svg>'],
    ["data uri", '<svg><image data:x/></svg>'],
    ["doctype entity", '<svg><!ENTITY x "y"></svg>'],
    ["uppercase tag", "<svg><SCRIPT>x</SCRIPT></svg>"],
  ])("rejects %s", (_n, svg) => expect(checkSvg(svg)).not.toBeNull());
  it("rejects files over the size cap", () => expect(checkSvg(ok + " ".repeat(MAX_SVG_BYTES))).not.toBeNull());
});
