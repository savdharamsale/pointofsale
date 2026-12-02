import { NextRequest, NextResponse } from 'next/server';
import { LiteParse, models } from '@llamaindex/liteparse';
import { MASTER_CATALOG_SEED } from '@/lib/data/master-catalog-seed';
import { parseOcrInvoiceText } from '@/lib/pos/invoice-ocr-parser';

export const runtime = 'nodejs';

let modelReadyPromise: Promise<void> | null = null;

async function ensureOcriaNano(): Promise<'ocria-nano' | 'tesseract'> {
  try {
    if (!modelReadyPromise) {
      modelReadyPromise = models.pull('ocria-nano', { quiet: true }).then(() => undefined);
    }
    await modelReadyPromise;
    return 'ocria-nano';
  } catch {
    return 'tesseract';
  }
}

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get('content-type') ?? '';

    if (contentType.includes('application/json')) {
      const body = (await request.json()) as { text?: string };
      const rawText = body.text ?? '';
      const parsed = parseOcrInvoiceText(rawText, MASTER_CATALOG_SEED);
      return NextResponse.json({
        engine: 'ocria-nano-1',
        rawText,
        parsed,
      });
    }

    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Missing invoice file' }, { status: 400 });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const backend = await ensureOcriaNano();
    const parser = new LiteParse({
      ocrBackend: backend,
      ocrEnabled: true,
      outputFormat: 'markdown',
      maxPages: 10,
    });

    const result = await parser.parse(bytes);
    const rawText = result.text ?? '';
    const parsed = parseOcrInvoiceText(rawText, MASTER_CATALOG_SEED);

    return NextResponse.json({
      engine: backend === 'ocria-nano' ? 'ocria-nano-1' : 'liteparse-fallback',
      rawText,
      parsed,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : 'Failed to parse vendor invoice',
      },
      { status: 500 },
    );
  }
}
