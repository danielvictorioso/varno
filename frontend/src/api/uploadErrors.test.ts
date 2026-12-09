import { describe, expect, it } from "vitest";
import { uploadErrorMessage } from "@/api/adminCare";
import { describeError, parseProblem } from "@/api/errors";

describe("upload and error wording", () => {
  it("maps a non-JSON 413 from the web proxy to the friendly size message", async () => {
    const html = new Response("<html><body><h1>413 Request Entity Too Large</h1></body></html>", { status: 413, statusText: "Request Entity Too Large", headers: { "content-type": "text/html" } });
    const err = await parseProblem(html);
    expect(err.status).toBe(413);
    expect(uploadErrorMessage(err)).toMatch(/too large\. Use a file under 8 MB/);
  });

  it("never surfaces a raw Error message", () => {
    expect(describeError(new Error("Failed to fetch"))).toBe("Something went wrong. Try again.");
  });
});
