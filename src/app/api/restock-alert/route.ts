import { NextRequest, NextResponse } from "next/server";
import { getProductById } from "@/lib/catalog";
import { addRestockAlert } from "@/lib/insights";
import { SizeCode } from "@/types/truefit";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      productId?: string;
      size?: SizeCode;
      contact?: string;
    };

    if (!body.productId || !getProductById(body.productId)) {
      return NextResponse.json({ error: "Product not found", code: "PRODUCT_NOT_FOUND" }, { status: 404 });
    }
    if (!body.size || !["S", "M", "L", "XL"].includes(body.size)) {
      return NextResponse.json({ error: "Invalid size", code: "INVALID_SIZE" }, { status: 400 });
    }
    if (!body.contact || body.contact.trim().length < 3) {
      return NextResponse.json({ error: "Enter an email or phone for restock alert.", code: "INVALID_CONTACT" }, { status: 400 });
    }

    const result = await addRestockAlert({
      productId: body.productId,
      size: body.size,
      contact: body.contact,
    });

    return NextResponse.json(
      {
        ok: true,
        ...result,
        message: `Added restock alert for Size ${body.size}.`,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save alert", code: "RESTOCK_ERROR" },
      { status: 400 }
    );
  }
}
