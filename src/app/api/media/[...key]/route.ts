import { NextRequest, NextResponse } from "next/server";
import { getServerConfig } from "@/lib/config";
import { getLocalRawMedia } from "@/lib/storage";
import { createMockGlbBuffer } from "@/lib/threeDService";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ key: string[] }> }
) {
  const { key } = await context.params;
  const joinedKey = key.join("/");
  let file = await getLocalRawMedia(joinedKey);
  if (
    !file &&
    joinedKey.startsWith("models/") &&
    joinedKey.endsWith(".glb") &&
    (getServerConfig().mockMode || !getServerConfig().modal.enabled)
  ) {
    const bytes = await createMockGlbBuffer();
    file = {
      bytes,
      contentType: "model/gltf-binary",
      etag: `"mock-${joinedKey}"`,
    };
  }
  if (!file) {
    return NextResponse.json({ error: "Media file not found", code: "NOT_FOUND" }, { status: 404 });
  }

  const ifNoneMatch = req.headers.get("if-none-match");
  if (ifNoneMatch && ifNoneMatch === file.etag) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: file.etag,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  }

  return new NextResponse(new Uint8Array(file.bytes), {
    status: 200,
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.bytes.length),
      ETag: file.etag,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
