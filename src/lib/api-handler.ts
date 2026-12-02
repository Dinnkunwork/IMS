import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError, type ZodTypeAny, type z } from "zod";
import { AppError, ValidationError } from "@/lib/utils";

export function jsonOk<T>(data: T, meta?: Record<string, unknown>, init?: ResponseInit) {
  return NextResponse.json(meta ? { data, meta } : { data }, {
    status: 200,
    ...init,
  });
}

export function jsonCreated<T>(data: T) {
  return NextResponse.json({ data }, { status: 201 });
}

export async function parseJsonBody<S extends ZodTypeAny>(
  req: Request,
  schema: S
): Promise<z.output<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ValidationError("Payload JSON tidak valid atau kosong.");
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ValidationError("Validasi data gagal.", parsed.error.flatten());
  }
  return parsed.data;
}

export function handleApiError(err: unknown) {
  if (err instanceof AppError) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      },
      { status: err.statusCode }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Input tidak valid.",
          details: err.flatten(),
        },
      },
      { status: 422 }
    );
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      const target = Array.isArray(err.meta?.target) ? err.meta.target.join(", ") : "field unik";
      return NextResponse.json(
        {
          error: {
            code: "CONFLICT",
            message: `Data duplikat terdeteksi pada ${target}.`,
          },
        },
        { status: 409 }
      );
    }
    if (err.code === "P2003") {
      return NextResponse.json(
        {
          error: {
            code: "FOREIGN_KEY_CONFLICT",
            message: "Operasi ditolak karena masih terdapat data terkait atau referensi tidak ditemukan.",
          },
        },
        { status: 409 }
      );
    }
    if (err.code === "P2025") {
      return NextResponse.json(
        {
          error: {
            code: "NOT_FOUND",
            message: "Data yang diminta tidak ditemukan.",
          },
        },
        { status: 404 }
      );
    }
  }

  console.error("[IMS API Error]", err instanceof Error ? err.message : "Unknown error");
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "Terjadi kesalahan internal pada server.",
      },
    },
    { status: 500 }
  );
}
