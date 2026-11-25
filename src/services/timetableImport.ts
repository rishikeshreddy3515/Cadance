import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { Linking } from 'react-native';
import { readSheet } from 'read-excel-file/universal';
import { z } from 'zod';
import { supabase, isSupabaseConfigured, getAuthenticatedSupabaseUser } from '../api/supabaseClient';
import {
  MAX_TIMETABLE_FILE_BYTES,
  TimetableClassDraft,
  formatGridAsPromptText,
  parseCsvToGrid,
  tryDirectStructuredGridParse,
  validateTimetableDraft,
} from '../utils/timetableParser';
import { getDeviceTimezone } from '../utils/timezone';

export type TimetableImportSource = 'gallery' | 'camera' | 'pdf' | 'spreadsheet';

export type TimetableImportOutcome =
  | {
      status: 'success';
      usedAi: boolean;
      fileName: string;
      classes: TimetableClassDraft[];
      warnings: string[];
    }
  | { status: 'canceled' }
  | { status: 'denied' | 'blocked'; message: string }
  | { status: 'error'; message: string };

const ClientParsedClassSchema = z.object({
  title: z.string().trim().min(1).max(120),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  endTime: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/),
  location: z.string().trim().max(80).optional(),
  instructor: z.string().trim().max(80).optional(),
  confidence: z.number().min(0).max(1),
  issue: z.string().trim().max(140).optional(),
});

const ClientParseResponseSchema = z.object({
  success: z.literal(true),
  model: z.string().optional(),
  classes: z.array(ClientParsedClassSchema).max(80),
  warnings: z.array(z.string()).optional(),
});

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;

    const c0 = b0 >> 2;
    const c1 = ((b0 & 0x03) << 4) | (b1 >> 4);
    const c2 = ((b1 & 0x0f) << 2) | (b2 >> 6);
    const c3 = b2 & 0x3f;

    output += BASE64_ALPHABET[c0];
    output += BASE64_ALPHABET[c1];
    output += i + 1 < bytes.length ? BASE64_ALPHABET[c2] : '=';
    output += i + 2 < bytes.length ? BASE64_ALPHABET[c3] : '=';
  }
  return output;
}

export function decodeUtf8Bytes(buffer: ArrayBuffer): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8').decode(new Uint8Array(buffer));
  }
  const bytes = new Uint8Array(buffer);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function estimateBase64Bytes(b64: string): number {
  const cleaned = b64.replace(/\s+/g, '');
  return Math.floor((cleaned.length * 3) / 4);
}

function formatExcelCell(cell: unknown): string {
  if (cell == null) return '';
  if (cell instanceof Date && !Number.isNaN(cell.getTime())) {
    // Time-only cells in Excel spreadsheets deserialize near 1899-12-30 UTC
    const hh = String(cell.getUTCHours()).padStart(2, '0');
    const mm = String(cell.getUTCMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  }
  return String(cell).trim();
}

export async function parseXlsxArrayBufferToGrid(buffer: ArrayBuffer): Promise<string[][]> {
  const sheetData = await readSheet(buffer);
  return sheetData.map((row) => (Array.isArray(row) ? row.map((cell) => formatExcelCell(cell)) : []));
}

async function readPickedDocumentBuffer(asset: DocumentPicker.DocumentPickerAsset): Promise<ArrayBuffer> {
  if (asset.file && typeof asset.file.arrayBuffer === 'function') {
    return await asset.file.arrayBuffer();
  }
  const response = await fetch(asset.uri);
  if (!response.ok) {
    throw new Error(`Could not read picked file (${response.status}).`);
  }
  return await response.arrayBuffer();
}

async function invokeParseTimetableEdge(payload: {
  mode: 'file' | 'grid_text';
  fileName: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  base64Data?: string;
  gridText?: string;
}): Promise<TimetableImportOutcome> {
  if (!isSupabaseConfigured()) {
    return {
      status: 'error',
      message: 'Cloud AI backend is not configured. Import a clean CSV/XLSX timetable to parse locally.',
    };
  }

  const realUser = await getAuthenticatedSupabaseUser();
  if (!realUser) {
    return {
      status: 'error',
      message: 'Please sign in with an account to scan timetable images, PDFs, or complex spreadsheets.',
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke('parse-timetable', {
      body: {
        ...payload,
        timeZone: getDeviceTimezone(),
      },
    });

    if (error) {
      return {
        status: 'error',
        message: error.message || 'AI timetable parsing failed. Try a clearer image or CSV/XLSX export.',
      };
    }

    const parsed = ClientParseResponseSchema.safeParse(data);
    if (!parsed.success) {
      const serverErr = typeof (data as any)?.error === 'string' ? (data as any).error : null;
      return {
        status: 'error',
        message: serverErr || 'Unexpected response format from AI timetable parser.',
      };
    }

    const drafts: TimetableClassDraft[] = parsed.data.classes.map((c, idx) =>
      validateTimetableDraft({
        id: `ai-draft-${Date.now()}-${idx}`,
        title: c.title,
        dayOfWeek: c.dayOfWeek,
        startTime: c.startTime,
        endTime: c.endTime,
        location: c.location,
        instructor: c.instructor,
        confidence: c.confidence,
        issue: c.issue,
      })
    );

    if (drafts.length === 0) {
      return {
        status: 'error',
        message: 'No recurring classes were detected in this file. Try cropping closer or adding classes manually.',
      };
    }

    return {
      status: 'success',
      usedAi: true,
      fileName: payload.fileName,
      classes: drafts,
      warnings: parsed.data.warnings || [],
    };
  } catch (err: any) {
    return {
      status: 'error',
      message: err?.message || 'Network error while parsing timetable.',
    };
  }
}

function resolveImageMimeType(asset: ImagePicker.ImagePickerAsset): 'image/jpeg' | 'image/png' | 'image/webp' {
  const mime = (asset.mimeType || '').toLowerCase();
  const uri = (asset.uri || '').toLowerCase();
  if (mime.includes('png') || uri.endsWith('.png')) return 'image/png';
  if (mime.includes('webp') || uri.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export const timetableImportService = {
  openAppSettings: () => Linking.openSettings().catch(() => {}),

  async importFromImage(mode: 'gallery' | 'camera'): Promise<TimetableImportOutcome> {
    try {
      const perm =
        mode === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        return {
          status: perm.canAskAgain ? 'denied' : 'blocked',
          message:
            mode === 'camera'
              ? perm.canAskAgain
                ? 'Camera permission is needed to take a photo of your timetable.'
                : 'Camera access is blocked in Android settings. Open Settings to allow camera access.'
              : perm.canAskAgain
                ? 'Photo library permission is needed to pick a timetable image.'
                : 'Photo library access is blocked in Android settings. Open Settings to grant permission.',
        };
      }

      const result =
        mode === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              allowsEditing: false,
              quality: 0.85,
              base64: true,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsEditing: false,
              quality: 0.85,
              base64: true,
            });

      if (result.canceled || !result.assets?.[0]) {
        return { status: 'canceled' };
      }

      const asset = result.assets[0];
      if (typeof asset.fileSize === 'number' && asset.fileSize > MAX_TIMETABLE_FILE_BYTES) {
        return {
          status: 'error',
          message: 'Selected image exceeds the 8 MB upload limit. Please crop or resize it below 8 MB.',
        };
      }

      let base64Data = asset.base64 || '';
      if (!base64Data) {
        const res = await fetch(asset.uri);
        const buf = await res.arrayBuffer();
        if (buf.byteLength > MAX_TIMETABLE_FILE_BYTES) {
          return {
            status: 'error',
            message: 'Selected image exceeds the 8 MB upload limit.',
          };
        }
        base64Data = arrayBufferToBase64(buf);
      } else if (estimateBase64Bytes(base64Data) > MAX_TIMETABLE_FILE_BYTES) {
        return {
          status: 'error',
          message: 'Selected image exceeds the 8 MB upload limit.',
        };
      }

      return await invokeParseTimetableEdge({
        mode: 'file',
        fileName: asset.fileName || 'timetable-photo.jpg',
        mimeType: resolveImageMimeType(asset),
        base64Data,
      });
    } catch (err: any) {
      return {
        status: 'error',
        message: err?.message || 'Could not open image picker.',
      };
    }
  },

  async importFromPdf(): Promise<TimetableImportOutcome> {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf'],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (picked.canceled || !picked.assets?.[0]) {
        return { status: 'canceled' };
      }

      const asset = picked.assets[0];
      if (typeof asset.size === 'number' && asset.size > MAX_TIMETABLE_FILE_BYTES) {
        return {
          status: 'error',
          message: 'PDF exceeds the 8 MB upload limit. Export just the timetable pages to reduce file size.',
        };
      }

      const buffer = await readPickedDocumentBuffer(asset);
      if (buffer.byteLength > MAX_TIMETABLE_FILE_BYTES) {
        return {
          status: 'error',
          message: 'PDF exceeds the 8 MB upload limit.',
        };
      }

      const base64Data = arrayBufferToBase64(buffer);
      return await invokeParseTimetableEdge({
        mode: 'file',
        fileName: asset.name || 'timetable.pdf',
        mimeType: 'application/pdf',
        base64Data,
      });
    } catch (err: any) {
      return {
        status: 'error',
        message: err?.message || 'Could not read selected PDF.',
      };
    }
  },

  async importFromSpreadsheet(): Promise<TimetableImportOutcome> {
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: [
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'application/vnd.ms-excel',
          'text/csv',
          'text/comma-separated-values',
          'text/plain',
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (picked.canceled || !picked.assets?.[0]) {
        return { status: 'canceled' };
      }

      const asset = picked.assets[0];
      const nameLower = (asset.name || '').toLowerCase();
      const mimeLower = (asset.mimeType || '').toLowerCase();

      if (typeof asset.size === 'number' && asset.size > MAX_TIMETABLE_FILE_BYTES) {
        return {
          status: 'error',
          message: 'Spreadsheet exceeds the 8 MB file limit.',
        };
      }

      if (nameLower.endsWith('.xls') && !nameLower.endsWith('.xlsx')) {
        return {
          status: 'error',
          message: 'Legacy .xls files are not supported directly. Save as .xlsx or .csv and retry.',
        };
      }

      const buffer = await readPickedDocumentBuffer(asset);
      if (buffer.byteLength > MAX_TIMETABLE_FILE_BYTES) {
        return {
          status: 'error',
          message: 'Spreadsheet exceeds the 8 MB file limit.',
        };
      }

      const isCsv =
        nameLower.endsWith('.csv') ||
        nameLower.endsWith('.tsv') ||
        nameLower.endsWith('.txt') ||
        mimeLower.includes('csv') ||
        mimeLower.startsWith('text/');

      const grid: string[][] = isCsv
        ? parseCsvToGrid(decodeUtf8Bytes(buffer))
        : await parseXlsxArrayBufferToGrid(buffer);

      if (grid.length === 0) {
        return {
          status: 'error',
          message: 'Spreadsheet appears empty.',
        };
      }

      const directResult = tryDirectStructuredGridParse(grid);
      if (directResult.confident && directResult.classes.length > 0) {
        return {
          status: 'success',
          usedAi: false,
          fileName: asset.name || 'timetable-sheet',
          classes: directResult.classes,
          warnings: [],
        };
      }

      const gridText = formatGridAsPromptText(grid);
      if (!gridText || gridText.trim().length < 5) {
        return {
          status: 'error',
          message: 'Could not read tabular data from spreadsheet.',
        };
      }

      return await invokeParseTimetableEdge({
        mode: 'grid_text',
        fileName: asset.name || 'timetable.xlsx',
        gridText,
      });
    } catch (err: any) {
      return {
        status: 'error',
        message: err?.message || 'Failed to parse spreadsheet.',
      };
    }
  },
};
