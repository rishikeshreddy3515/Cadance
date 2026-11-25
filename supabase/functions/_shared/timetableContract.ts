import { z } from 'zod';

export const MAX_TIMETABLE_BYTES = 8 * 1024 * 1024; // 8 MB binary limit
export const MAX_TIMETABLE_BASE64_LEN = Math.ceil((MAX_TIMETABLE_BYTES * 4) / 3) + 128;

export const ALLOWED_TIMETABLE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/csv',
  'text/plain',
] as const;

export const HHMMRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const TimetableExtractedClassSchema = z.object({
  title: z.string().trim().min(1).max(120),
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: z.string().regex(HHMMRegex, 'startTime must be HH:MM (00:00-23:59)'),
  endTime: z.string().regex(HHMMRegex, 'endTime must be HH:MM (00:00-23:59)'),
  location: z.string().trim().max(80).optional(),
  instructor: z.string().trim().max(80).optional(),
  confidence: z.number().min(0).max(1),
  issue: z.string().trim().max(140).optional(),
});

export type TimetableExtractedClass = z.infer<typeof TimetableExtractedClassSchema>;

export const ParseTimetableRequestSchema = z
  .object({
    mode: z.enum(['file', 'grid_text']),
    fileName: z.string().trim().max(120).optional(),
    mimeType: z.enum(ALLOWED_TIMETABLE_MIME_TYPES).optional(),
    base64Data: z.string().max(MAX_TIMETABLE_BASE64_LEN).optional(),
    gridText: z.string().max(40_000).optional(),
    timeZone: z.string().trim().max(80).optional(),
  })
  .superRefine((val, ctx) => {
    if (val.mode === 'file') {
      if (!val.base64Data || !val.mimeType) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'File mode requires mimeType and base64Data.',
        });
      }
      if (val.mimeType !== 'image/jpeg' && val.mimeType !== 'image/png' && val.mimeType !== 'image/webp' && val.mimeType !== 'application/pdf') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'File upload must be JPEG, PNG, WebP, or PDF.',
        });
      }
    } else if (!val.gridText || val.gridText.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Spreadsheet gridText must not be empty.',
      });
    }
  });

export const ParseTimetableOutputSchema = z.object({
  classes: z.array(TimetableExtractedClassSchema).max(80),
  warnings: z.array(z.string().max(160)).max(12).optional(),
});

export type ParseTimetableOutput = z.infer<typeof ParseTimetableOutputSchema>;
