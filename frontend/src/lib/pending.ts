// Hand a dropped File from one page to another without serialising it.
let pending: File | null = null;

export function setPendingFile(f: File | null) {
  pending = f;
}

export function takePendingFile(): File | null {
  const f = pending;
  pending = null;
  return f;
}
