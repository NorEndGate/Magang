import { useEffect, useState, type ChangeEvent } from 'react';
import { Download, Eye, Image as ImageIcon, Loader2, Upload, X } from 'lucide-react';

import { downloadTicketAttachmentBlob } from '@/api/tickets';
import { AlertBanner } from '@/components/StatusFeedback';
import { formatDateTime, formatFileSize } from '@/components/TicketBadges';
import { getErrorMessage } from '@/lib/apiClient';
import type { TicketAttachmentResponse } from '@/types/api';

const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function validateImageFile(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return `Format "${file.name}" tidak didukung. Gunakan PNG, JPEG, atau WEBP.`;
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `Ukuran "${file.name}" melebihi batas maksimum 5 MB.`;
  }
  return null;
}

interface AttachmentGalleryProps {
  attachments: TicketAttachmentResponse[];
  canUpload: boolean;
  isUploading: boolean;
  onUploadFile: (file: File) => void;
}

export function AttachmentGallery({
  attachments,
  canUpload,
  isUploading,
  onUploadFile,
}: AttachmentGalleryProps) {
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [preview, setPreview] = useState<{
    filename: string;
    objectUrl: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (preview?.objectUrl) {
        URL.revokeObjectURL(preview.objectUrl);
      }
    };
  }, [preview]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const validationErr = validateImageFile(file);
    if (validationErr) {
      setUploadError(validationErr);
      return;
    }
    setUploadError(null);
    onUploadFile(file);
  };

  const handlePreview = async (att: TicketAttachmentResponse) => {
    setLoadingId(att.id);
    setUploadError(null);
    try {
      const blob = await downloadTicketAttachmentBlob(att.download_url);
      const url = URL.createObjectURL(blob);
      setPreview((prev) => {
        if (prev?.objectUrl) URL.revokeObjectURL(prev.objectUrl);
        return { filename: att.original_filename, objectUrl: url };
      });
    } catch (err) {
      setUploadError(getErrorMessage(err, 'Gagal memuat pratinjau gambar.'));
    } finally {
      setLoadingId(null);
    }
  };

  const handleDownload = async (att: TicketAttachmentResponse) => {
    setLoadingId(att.id);
    setUploadError(null);
    try {
      const blob = await downloadTicketAttachmentBlob(att.download_url);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = att.original_filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setUploadError(getErrorMessage(err, 'Gagal mengunduh lampiran.'));
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ImageIcon className="h-4 w-4 text-indigo-600" />
            Lampiran Bukti Gambar ({attachments.length})
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Hanya untuk bukti visual Resolver; gambar tidak dikirim ke AI (D16). Format PNG/JPEG/WEBP maks 5 MB.
          </p>
        </div>

        {canUpload && (
          <label
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 ${
              isUploading ? 'pointer-events-none opacity-60' : ''
            }`}
          >
            {isUploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {isUploading ? 'Mengunggah...' : 'Unggah Gambar'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        )}
      </div>

      {uploadError && (
        <div className="mt-3">
          <AlertBanner variant="error">{uploadError}</AlertBanner>
        </div>
      )}

      {attachments.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
          Belum ada lampiran gambar pada tiket ini.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
          {attachments.map((att) => {
            const busy = loadingId === att.id;
            return (
              <li
                key={att.id}
                className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-semibold text-slate-800">
                    {att.original_filename}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {formatFileSize(att.file_size)} · Diunggah oleh{' '}
                    {att.uploaded_by.full_name} · {formatDateTime(att.created_at)}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePreview(att)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    Lihat
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownload(att)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Unduh
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Lightbox Preview Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4"
          onClick={() => setPreview(null)}
        >
          <div
            className="max-h-[90vh] max-w-4xl overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <p className="truncate text-sm font-semibold text-slate-900">
                {preview.filename}
              </p>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex max-h-[80vh] items-center justify-center overflow-auto bg-slate-950 p-4">
              <img
                src={preview.objectUrl}
                alt={preview.filename}
                className="max-h-[75vh] w-auto rounded object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
