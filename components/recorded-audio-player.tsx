"use client";

import { useState } from "react";
import { useBilingualText } from "@/lib/display-language";

export function RecordedAudioPlayer({ src, label, audioId }: { src: string; label?: string; audioId?: string }) {
  const t = useBilingualText();
  const [error, setError] = useState("");
  const canDownload = src.startsWith("/api/storage/vault/audio/") && !src.endsWith(".chunks.json");

  return (
    <div className="space-y-1">
      {label ? <p className="text-xs font-semibold text-slate-600">{label}</p> : null}
      <audio
        id={audioId}
        className="w-full"
        controls
        preload="metadata"
        src={src}
        onCanPlay={() => setError("")}
        onError={() => setError(t("មិនអាចចាក់ឯកសារសំឡេងនេះបានទេ។ សូមបើកសំឡេងដោយផ្ទាល់។", "The audio file cannot play in the player. Open the audio directly."))}
      />
      {error ? (
        <p className="text-xs text-red-600">
          {error}{" "}
          <a className="font-semibold underline" href={src} rel="noreferrer" target="_blank">
            {t("បើកសំឡេង", "Open audio")}
          </a>
        </p>
      ) : null}
      {canDownload ? (
        <a className="inline-block text-xs font-semibold text-leaf underline" href={`${src}?download=1`}>
          {t("ទាញយកសំឡេងដើម", "Download original audio")}
        </a>
      ) : null}
    </div>
  );
}
