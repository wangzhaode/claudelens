import { useCallback, useRef, useState } from 'react';

interface Props {
  onLoad: (text: string) => void;
}

export function FileUpload({ onLoad }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFile = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = () => onLoad(reader.result as string);
    reader.readAsText(file);
  }, [onLoad]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-6">
      <h1 className="text-4xl font-bold text-white">
        Claude<span className="text-purple-400">Lens</span>
      </h1>
      <p className="text-gray-400 text-lg">Visualize Claude Code conversation flows</p>
      <div
        className={`w-[500px] h-48 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center gap-3 cursor-pointer transition-colors ${
          dragging ? 'border-purple-400 bg-purple-400/10' : 'border-gray-600 hover:border-gray-400'
        }`}
        onDragOver={e => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        onClick={() => inputRef.current?.click()}
      >
        <svg className="w-10 h-10 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
        </svg>
        <span className="text-gray-400">Drop a <code className="text-purple-300 bg-purple-900/30 px-1.5 py-0.5 rounded">.jsonl</code> file here or click to browse</span>
        <span className="text-gray-600 text-sm">From ~/.claude/projects/</span>
      </div>
      <input ref={inputRef} type="file" accept=".jsonl" className="hidden" onChange={e => {
        const f = e.target.files?.[0];
        if (f) handleFile(f);
      }} />
    </div>
  );
}
