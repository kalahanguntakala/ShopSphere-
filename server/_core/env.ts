export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  forgeApiKeyBackup: process.env.BUILT_IN_FORGE_API_KEY_BACKUP ?? "",
  // Default chat + transcription models (Groq requires an explicit model name).
  llmModel: process.env.LLM_MODEL ?? "llama-3.3-70b-versatile",
  whisperModel: process.env.WHISPER_MODEL ?? "whisper-large-v3",
  devFakeAuth: process.env.DEV_FAKE_AUTH === "1",
};
