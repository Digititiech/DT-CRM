import { describe, it, expect } from "vitest";
import { resolveType, sniffType } from "../src/lib/files/sniff";

const b = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)).concat(Array(16).fill(0)));

describe("file type from bytes", () => {
  it("knows WhatsApp's videos, voice notes, photos and documents", () => {
    expect(sniffType(b([0, 0, 0, 24], "ftypmp42"))?.ext).toBe("mp4");
    expect(sniffType(b([0, 0, 0, 24], "ftyp3gp4"))?.ext).toBe("3gp");
    expect(sniffType(b([0, 0, 0, 24], "ftypqt  "))?.ext).toBe("mov");
    expect(sniffType(b("OggS"))?.mime).toBe("audio/ogg");
    expect(sniffType(b([0xff, 0xd8, 0xff, 0xe0]))?.ext).toBe("jpg");
    expect(sniffType(b("%PDF-1.7"))?.ext).toBe("pdf");
    expect(sniffType(b([0x50, 0x4b, 3, 4], "word/document.xml"))?.ext).toBe("docx");
  });
  it("uses the bytes when the stored type is missing or generic", () => {
    const mp4 = b([0, 0, 0, 24], "ftypisom");
    expect(resolveType(mp4, "application/octet-stream")).toEqual({ mime: "video/mp4", ext: "mp4" });
    expect(resolveType(mp4, null).ext).toBe("mp4");
    expect(resolveType(b("OggS"), "audio/ogg; codecs=opus")).toEqual({ mime: "audio/ogg; codecs=opus", ext: "ogg" });
    expect(resolveType(b("??????????????"), null)).toEqual({ mime: "application/octet-stream", ext: "bin" });
  });
});
