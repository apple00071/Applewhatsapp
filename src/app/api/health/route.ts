import { NextResponse } from 'next/server';
import { serverEnv } from '@/lib/env';

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: 'Apple Interiors WhatsApp Manager',
    apiVersion: serverEnv.whatsapp.apiVersion,
    demoMode: serverEnv.app.demoMode,
    timestamp: new Date().toISOString(),
  });
}
