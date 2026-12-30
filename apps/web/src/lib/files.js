// Bounded evidence file helper. The API accepts at most 12,288 bytes per item.
// This client checks size before reading and never writes file content to storage.

export const MAX_EVIDENCE_BYTES = 12288;

export function validateEvidenceFile(file) {
  if (!file) return 'Choose a file first.';
  if (!Number.isFinite(file.size) || file.size < 1) return 'The file is empty.';
  if (file.size > MAX_EVIDENCE_BYTES) return 'The file is larger than 12,288 bytes.';
  return null;
}

export function fileToBase64(file) {
  const problem = validateEvidenceFile(file);
  if (problem) return Promise.reject(new Error(problem));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The file could not be read.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      if (comma < 0) {
        reject(new Error('The file could not be read.'));
        return;
      }
      resolve(result.slice(comma + 1));
    };
    reader.readAsDataURL(file);
  });
}
