import { useEffect, useState } from 'react';
import { ApiError, download, messageOf } from '../../api.ts';

/** Baixa o laudo, se houver, e depois as imagens, na ordem. Os endereços valem só enquanto a tela está aberta. */
export function useFiles(path: string, reportId: string | null, imageIds: readonly string[], onSignedOut: () => void, organization?: { id: string }) {
  const [report, setReport] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [error, setError] = useState('');
  const ids = imageIds.join();
  useEffect(() => {
    if (!reportId && !ids) return;
    let current = true;
    const urls: string[] = [];
    const open = async (id: string) => {
      const file = await download(`${path}?id=${id}`, organization?.id);
      if (!current) return '';
      const url = URL.createObjectURL(file);
      urls.push(url);
      return url;
    };
    void (async () => {
      try {
        if (reportId) setReport(await open(reportId));
        for (const id of ids ? ids.split(',') : []) {
          const url = await open(id);
          if (!current) return;
          setImages((list) => [...list, url]);
        }
      } catch (failure) {
        if (!current) return;
        if (failure instanceof ApiError && failure.code === 'signed_out') onSignedOut();
        else setError(messageOf(failure));
      }
    })();
    return () => {
      current = false;
      setReport('');
      setImages([]);
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [path, reportId, ids, organization, onSignedOut]);
  return { report, images, error };
}
