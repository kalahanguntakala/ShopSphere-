import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { publicProcedure, router } from "./_core/trpc";
import { ENV } from "./_core/env";

/**
 * Voice transcription via Groq Whisper (OpenAI-compatible audio endpoint).
 *
 * The browser records audio with MediaRecorder and sends it as base64; we
 * forward the bytes straight to {forgeApiUrl}/v1/audio/transcriptions, which is
 * pointed at Groq. No external object storage is required.
 */
export const voiceRouter = router({
  transcribe: publicProcedure
    .input(
      z.object({
        audioBase64: z.string().min(1),
        mimeType: z.string().default("audio/webm"),
      })
    )
    .mutation(async ({ input }) => {
      if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Transcription service is not configured.",
        });
      }

      const buffer = Buffer.from(input.audioBase64, "base64");
      const ext = input.mimeType.includes("wav")
        ? "wav"
        : input.mimeType.includes("mp4") || input.mimeType.includes("m4a")
        ? "m4a"
        : "webm";

      const form = new FormData();
      form.append(
        "file",
        new Blob([new Uint8Array(buffer)], { type: input.mimeType }),
        `audio.${ext}`
      );
      form.append("model", ENV.whisperModel);
      form.append("response_format", "json");

      const base = ENV.forgeApiUrl.replace(/\/$/, "");
      const res = await fetch(`${base}/v1/audio/transcriptions`, {
        method: "POST",
        headers: { authorization: `Bearer ${ENV.forgeApiKey}` },
        body: form,
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: `Transcription failed: ${res.status} ${detail.slice(0, 200)}`,
        });
      }

      const data = (await res.json()) as { text?: string };
      return { text: data.text ?? "" };
    }),
});
